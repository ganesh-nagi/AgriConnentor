export interface Env {
  ASSETS: Fetcher
  ORIGIN_BASE_URL: string
  CF_ACCESS_CLIENT_ID?: string
  CF_ACCESS_CLIENT_SECRET?: string
}

function rewriteApiPath(pathname: string): string {
  if (pathname === '/api/health') {
    return '/actuator/health'
  }
  return pathname
}

function sanitizeSetCookie(cookie: string): string {
  // Strip any origin Domain=... attribute so cookies bind to the public same-origin Worker host.
  return cookie.replace(/;\s*Domain=[^;]*/gi, '')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incomingUrl = new URL(request.url)

    if (!incomingUrl.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    const originBase = (env.ORIGIN_BASE_URL || '').replace(/\/+$/, '')
    if (!originBase) {
      return new Response(
        JSON.stringify({ code: 'ORIGIN_NOT_CONFIGURED', detail: 'Backend origin URL is not configured.' }),
        { status: 502, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
      )
    }

    const targetPath = rewriteApiPath(incomingUrl.pathname)
    const targetUrl = new URL(targetPath + incomingUrl.search, originBase)

    const forwardHeaders = new Headers(request.headers)
    forwardHeaders.delete('host')
    forwardHeaders.delete('cf-connecting-ip')
    forwardHeaders.delete('cf-ipcountry')
    forwardHeaders.delete('cf-ray')
    forwardHeaders.delete('cf-visitor')
    forwardHeaders.set('X-Forwarded-Proto', 'https')
    forwardHeaders.set('X-Forwarded-Host', incomingUrl.host)

    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
      forwardHeaders.set('CF-Access-Client-Id', env.CF_ACCESS_CLIENT_ID)
      forwardHeaders.set('CF-Access-Client-Secret', env.CF_ACCESS_CLIENT_SECRET)
    }

    const method = request.method.toUpperCase()
    const hasBody = method !== 'GET' && method !== 'HEAD'

    let upstream: Response
    try {
      upstream = await fetch(targetUrl.toString(), {
        method,
        headers: forwardHeaders,
        body: hasBody ? request.body : undefined,
        redirect: 'manual',
        cf: {
          cacheTtl: 0,
          cacheEverything: false,
        },
      } as RequestInit)
    } catch {
      return new Response(
        JSON.stringify({
          code: 'BACKEND_UNREACHABLE',
          detail: 'The local AgriConnentor backend tunnel is currently unreachable.',
        }),
        { status: 502, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
      )
    }

    const responseHeaders = new Headers()
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase()
      if (lower === 'set-cookie' || lower === 'transfer-encoding') {
        return
      }
      responseHeaders.append(key, value)
    })

    const getSetCookie = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie
    if (typeof getSetCookie === 'function') {
      for (const cookie of getSetCookie.call(upstream.headers)) {
        responseHeaders.append('Set-Cookie', sanitizeSetCookie(cookie))
      }
    } else {
      const single = upstream.headers.get('set-cookie')
      if (single) {
        responseHeaders.append('Set-Cookie', sanitizeSetCookie(single))
      }
    }

    responseHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate')
    responseHeaders.set('Pragma', 'no-cache')

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    })
  },
}
