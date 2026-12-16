export class AuthError extends Error {
  constructor(
    readonly code: string,
    readonly status: number
  ) {
    super(code)
    this.name = 'AuthError'
  }
}

type Credentials = { email: string; password: string }
type SessionUser = { name: string }

async function requestAuth<ResponseBody>(
  endpoint: string,
  body?: Record<string, string>
): Promise<ResponseBody> {
  const response = await fetch(`/api/auth/${endpoint}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
  })

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as {
      code?: string
    } | null
    throw new AuthError(data?.code || 'AUTH_REQUEST_FAILED', response.status)
  }

  return response.json()
}

export async function getSession() {
  const { user } = await requestAuth<{ user: SessionUser | null }>(
    'get-session'
  )
  return user
}

export async function signIn(credentials: Credentials) {
  await requestAuth('sign-in/email', credentials)
}

export function signUp(credentials: Credentials & { name: string }) {
  return requestAuth<{ signedIn: boolean }>('sign-up/email', credentials)
}

export async function signOut() {
  await requestAuth('sign-out', {})
}

export async function requestPasswordReset(email: string, redirectTo: string) {
  await requestAuth('request-password-reset', { email, redirectTo })
}

export async function resetPassword(token: string, newPassword: string) {
  await requestAuth('reset-password', { token, newPassword })
}
