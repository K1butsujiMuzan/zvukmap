import type {
  OpenAPIObject,
  OperationObject,
  ResponseObject,
  SchemaObject,
} from '@nestjs/swagger';

const string = { type: 'string' } as const;
const boolean = { type: 'boolean' } as const;
const password = { ...string, format: 'password', writeOnly: true };
const dateTime = { ...string, format: 'date-time' };
const token = {
  ...string,
  description: 'Sensitive. Use the session cookie in the browser.',
};
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (
  properties: NonNullable<SchemaObject['properties']>,
  required = Object.keys(properties),
): SchemaObject => ({ type: 'object', properties, required });

const user = ref('AuthUser');
const session = ref('AuthSession');
const userAndToken = object({ user, token });
const trueValue = { ...boolean, enum: [true] };
const backupCodes = { type: 'array', items: string } as const;
const callbackURL = {
  ...string,
  description: 'Return URL on a trusted origin, or a relative path.',
};

export const authSchemas = {
  AuthUser: object(
    {
      id: string,
      name: string,
      email: { ...string, format: 'email' },
      emailVerified: boolean,
      image: { ...string, nullable: true },
      createdAt: dateTime,
      updatedAt: dateTime,
      twoFactorEnabled: boolean,
    },
    ['id', 'name', 'email', 'emailVerified', 'createdAt', 'updatedAt'],
  ),
  AuthSession: object(
    {
      id: string,
      userId: string,
      token,
      expiresAt: dateTime,
      createdAt: dateTime,
      updatedAt: dateTime,
      ipAddress: { ...string, nullable: true },
      userAgent: { ...string, nullable: true },
    },
    ['id', 'userId', 'token', 'expiresAt', 'createdAt', 'updatedAt'],
  ),
  AuthError: object({ code: string, message: string }, ['message']),
};

function json(
  description: string,
  schema: SchemaObject | ReturnType<typeof ref>,
): ResponseObject {
  return { description, content: { 'application/json': { schema } } };
}

const authErrors = {
  400: json(
    'Invalid request or unsupported authentication state',
    ref('AuthError'),
  ),
  403: json('Request origin or callback URL is not trusted', ref('AuthError')),
  429: {
    ...json('Too many requests', object({ message: string })),
    headers: { 'X-Retry-After': { schema: { type: 'integer' } } },
  },
};

const sessionRequired = [{ session: [] }];
const sessionOptional: OperationObject['security'] = [{}, { session: [] }];
const secondFactor: OperationObject['security'] = [
  { session: [] },
  { twoFactor: [] },
];

function post(
  summary: string,
  success: ResponseObject,
  options: {
    body?: SchemaObject;
    description?: string;
    security?: OperationObject['security'];
    errors?: OperationObject['responses'];
  } = {},
): { post: OperationObject } {
  const { body, description, security = [], errors } = options;
  return {
    post: {
      tags: ['Authentication'],
      summary,
      description,
      security,
      ...(body && {
        requestBody: {
          required: true,
          content: { 'application/json': { schema: body } },
        },
      }),
      responses: { 200: success, ...authErrors, ...errors },
    },
  };
}

const email = { ...string, format: 'email' };
const rememberMe = { ...boolean, default: true };
const trustDevice = {
  ...boolean,
  description: 'Remember this device after verification.',
};
const requiresSession = json('Valid session required', ref('AuthError'));
const verificationFailed = json(
  'Invalid code or missing verification cookie',
  ref('AuthError'),
);

// Better Auth mounts these product-facing browser flows outside Nest controllers.
export const authPaths: OpenAPIObject['paths'] = {
  '/api/auth/sign-up/email': post(
    'Register with email and password',
    json('User created and session cookie set', userAndToken),
    {
      body: object(
        {
          name: string,
          email,
          password: { ...password, minLength: 8, maxLength: 128 },
          rememberMe,
          image: string,
          callbackURL,
        },
        ['name', 'email', 'password'],
      ),
      errors: {
        422: json(
          'Email already in use (USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL)',
          ref('AuthError'),
        ),
      },
    },
  ),
  '/api/auth/sign-in/email': post(
    'Sign in with email and password',
    json('Signed in, or second factor required', {
      oneOf: [
        object({ user, token, redirect: boolean, url: string }, [
          'user',
          'token',
          'redirect',
        ]),
        object({
          twoFactorRedirect: trueValue,
          twoFactorMethods: {
            type: 'array',
            items: { ...string, enum: ['totp'] },
          },
        }),
      ],
    }),
    {
      description:
        'If twoFactorRedirect is true, keep the verification cookie and complete verify-totp or verify-backup-code before requesting the session.',
      body: object({ email, password, rememberMe, callbackURL }, [
        'email',
        'password',
      ]),
      errors: {
        401: json(
          'Invalid credentials (INVALID_EMAIL_OR_PASSWORD)',
          ref('AuthError'),
        ),
      },
    },
  ),
  '/api/auth/get-session': {
    get: {
      tags: ['Authentication'],
      summary: 'Read the current session',
      security: sessionOptional,
      parameters: [
        {
          name: 'disableRefresh',
          in: 'query',
          description: 'Send true to read without refreshing. Omit otherwise.',
          schema: { ...boolean, enum: [true] },
        },
      ],
      responses: {
        ...authErrors,
        200: json('Current session or literal JSON null when signed out', {
          ...object({ user, session }),
          nullable: true,
        }),
      },
    },
  },
  '/api/auth/sign-out': post(
    'Sign out',
    json(
      'Session cookie cleared. Also succeeds when signed out.',
      object({ success: trueValue }),
    ),
    { security: sessionOptional },
  ),
  '/api/auth/sign-in/social': post(
    'Start Google or GitHub sign-in',
    json(
      'OAuth authorization URL and redirect preference',
      object({ url: string, redirect: boolean }),
    ),
    {
      description:
        'Availability depends on server configuration. Navigate to url, then read get-session after the provider returns the browser to the trusted callback URL.',
      body: object(
        {
          provider: { ...string, enum: ['google', 'github'] },
          callbackURL,
          newUserCallbackURL: callbackURL,
          errorCallbackURL: callbackURL,
          disableRedirect: boolean,
        },
        ['provider'],
      ),
      errors: {
        404: json(
          'Provider is not configured (PROVIDER_NOT_FOUND)',
          ref('AuthError'),
        ),
      },
    },
  ),
  '/api/auth/two-factor/enable': post(
    'Start authenticator setup',
    json(
      'Secret in the TOTP URI and recovery codes. Verify a TOTP code to complete setup.',
      object({
        method: { ...string, enum: ['totp'] },
        totpURI: { ...string, format: 'uri' },
        backupCodes,
      }),
    ),
    {
      security: sessionRequired,
      body: object({ password, issuer: string }, ['password']),
      errors: { 401: requiresSession },
    },
  ),
  '/api/auth/two-factor/disable': post(
    'Disable the second factor',
    json('Second factor disabled', object({ status: trueValue })),
    {
      security: sessionRequired,
      body: object({ password }),
      errors: { 401: requiresSession },
    },
  ),
  '/api/auth/two-factor/get-totp-uri': post(
    'Read the configured authenticator URI',
    json(
      'Secret in the TOTP URI',
      object({ totpURI: { ...string, format: 'uri' } }),
    ),
    {
      security: sessionRequired,
      body: object({ password }),
      errors: { 401: requiresSession },
    },
  ),
  '/api/auth/two-factor/verify-totp': post(
    'Verify an authenticator code',
    json(
      'Code accepted. Sets the session cookie when completing sign-in.',
      userAndToken,
    ),
    {
      body: object({ code: { ...string, example: '012345' }, trustDevice }, [
        'code',
      ]),
      security: secondFactor,
      errors: { 401: verificationFailed },
    },
  ),
  '/api/auth/two-factor/verify-backup-code': post(
    'Verify a one-time recovery code',
    json(
      'Code accepted. Sets the session cookie when completing sign-in.',
      object({ user, token }, ['user']),
    ),
    {
      body: object({ code: string, trustDevice, disableSession: boolean }, [
        'code',
      ]),
      security: secondFactor,
      errors: {
        401: verificationFailed,
        409: json(
          'Concurrent use of the backup code. Retry the request.',
          ref('AuthError'),
        ),
      },
    },
  ),
  '/api/auth/two-factor/generate-backup-codes': post(
    'Replace recovery codes',
    json(
      'Existing recovery codes replaced',
      object({ status: trueValue, backupCodes }),
    ),
    {
      security: sessionRequired,
      body: object({ password }),
      errors: { 401: requiresSession },
    },
  ),
};
