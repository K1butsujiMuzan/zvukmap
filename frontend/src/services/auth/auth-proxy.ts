import type { NextRequest } from 'next/server'

const API_ORIGIN = 'https://zvukmap-api.duckdns.org'

const methods = {
  'get-session': 'GET',
  'sign-in/email': 'POST',
  'sign-up/email': 'POST',
  'request-password-reset': 'POST',
  'reset-password': 'POST',
  'sign-out': 'POST',
} as const

type UpstreamAuthBody = {
  code?: unknown
  token?: unknown
  user?: { name?: unknown } | null
}

function authCookies(cookie: string) {
  return cookie
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => /^(?:__Secure-|__Host-)?better-auth\./.test(pair))
    .join('; ')
}

export async function proxyAuth(
  request: NextRequest,
  { params }: { params: Promise<{ endpoint: string[] }> }
) {
  const endpoint = (await params).endpoint.join('/')
  const responseHeaders = new Headers({ 'Cache-Control': 'no-store' })

  if (!Object.hasOwn(methods, endpoint)) {
    return Response.json(
      { code: 'NOT_FOUND' },
      { status: 404, headers: responseHeaders }
    )
  }
  const method = methods[endpoint as keyof typeof methods]
  if (request.method !== method) {
    responseHeaders.set('Allow', method)
    return Response.json(
      { code: 'METHOD_NOT_ALLOWED' },
      { status: 405, headers: responseHeaders }
    )
  }
  const isPost = method === 'POST'
  const contentType = request.headers
    .get('content-type')
    ?.split(';')[0]
    ?.trim()
    .toLowerCase()
  if (isPost && contentType !== 'application/json') {
    return Response.json(
      { code: 'UNSUPPORTED_MEDIA_TYPE' },
      { status: 415, headers: responseHeaders }
    )
  }

  const headers = new Headers({ Accept: 'application/json' })
  if (isPost) headers.set('Content-Type', 'application/json')
  for (const name of [
    'origin',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-dest',
  ]) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const cookie = authCookies(request.headers.get('cookie') ?? '')
  if (cookie) headers.set('Cookie', cookie)

  try {
    const url = new URL(
      `/api/auth/${endpoint}`,
      process.env.ZVUKMAP_API_URL || API_ORIGIN
    )
    const upstream = await fetch(url, {
      method,
      headers,
      body: isPost ? await request.text() : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
    })
    for (const value of upstream.headers.getSetCookie()) {
      if (authCookies(value.split(';')[0]))
        responseHeaders.append('Set-Cookie', value)
    }

    const data: UpstreamAuthBody | null = await upstream
      .json()
      .catch(() => null)
    if (!upstream.ok) {
      const code =
        typeof data?.code === 'string' ? data.code : 'AUTH_REQUEST_FAILED'
      return Response.json(
        { code },
        { status: upstream.status, headers: responseHeaders }
      )
    }

    if (endpoint === 'get-session') {
      const name = data?.user?.name
      return Response.json(
        { user: typeof name === 'string' ? { name } : null },
        { headers: responseHeaders }
      )
    }
    if (endpoint === 'sign-up/email') {
      return Response.json(
        { signedIn: typeof data?.token === 'string' },
        { headers: responseHeaders }
      )
    }

    return Response.json({ success: true }, { headers: responseHeaders })
  } catch {
    return Response.json(
      { code: 'AUTH_UNAVAILABLE' },
      { status: 502, headers: responseHeaders }
    )
  }
}
