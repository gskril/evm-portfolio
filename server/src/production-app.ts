import { type Context, Hono, type Next } from 'hono'
import { serveStatic } from 'hono/bun'
import { compress } from 'hono/compress'
import { cors } from 'hono/cors'
import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import path from 'node:path'

/**
 * Wraps the API app so a single Bun server can serve the whole application in
 * production, matching what `vite preview` and its proxy used to do:
 *
 * - cross-origin requests are only allowed from localhost origins (CORS)
 * - requests with an unexpected `Host` header are rejected (DNS rebinding)
 * - `/api/*` → the API app with the `/api` prefix stripped
 * - `/dashboard/*` → the API app unchanged (bull-board's UI and assets)
 * - everything else → the built client, falling back to `index.html` so
 *   client-side routes work on reload
 */
export function createProductionApp(
  api: Hono,
  clientDist: string,
  { allowedHosts = [] }: { allowedHosts?: string[] } = {}
) {
  const root = new Hono()

  // Vite's default CORS policy: only pages served from localhost may read
  // responses cross-origin.
  root.use(
    '*',
    cors({
      origin: (origin) => (LOCALHOST_ORIGIN.test(origin) ? origin : null),
    })
  )

  // The app has no auth, so like Vite only answer to IPs, localhost and hosts
  // the user allowed. Otherwise any website could read and change the
  // portfolio through DNS rebinding.
  root.use('*', async (c, next) => {
    const host = c.req.header('host')
    if (isHostAllowed(host, allowedHosts)) return next()
    const hostname = JSON.stringify(host?.replace(/:\d+$/, '') ?? '')
    return c.text(
      `Blocked request. This host (${hostname}) is not allowed.\nTo allow this host, add ${hostname} to the ALLOWED_HOSTS environment variable.`,
      403
    )
  })

  // Strip the prefix and hand the request to the API app as-is, like the Vite
  // proxy does. (`root.route('/api', api)` would leave `/api` in the path that
  // bull-board's static handler resolves files from, and let unmatched API
  // requests fall through to the SPA shell.)
  const forwardToApi = (c: Context) => {
    const url = new URL(c.req.url)
    url.pathname = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/'
    return api.fetch(new Request(url.toString(), c.req.raw))
  }
  root.all('/api', forwardToApi)
  root.all('/api/*', forwardToApi)

  // bull-board renders its pages with `/dashboard/` as the base href, so its
  // assets and API are requested without the `/api` prefix.
  const forwardDashboard = (c: Context) => api.fetch(c.req.raw)
  root.all('/dashboard', forwardDashboard)
  root.all('/dashboard/*', forwardDashboard)

  // Like Vite, compress the client files (not the API responses above).
  root.use('*', compress())

  // Vite emits content-hashed files under /assets, so they can be cached
  // forever. A missing asset is a 404, not the SPA shell.
  root.use(
    '/assets/*',
    serveStatic({
      root: clientDist,
      onFound: (_path, c) => {
        c.header('Cache-Control', 'public, max-age=31536000, immutable')
      },
    })
  )
  root.all('/assets/*', (c) => c.notFound())

  // index.html must always be revalidated, or a cached copy could point at
  // asset hashes that no longer exist after an upgrade.
  const serveIndex = async (c: Context) => {
    const html = await Bun.file(path.join(clientDist, 'index.html')).text()
    const etag = `W/"${createHash('sha1').update(html).digest('base64url')}"`
    c.header('Cache-Control', 'no-cache')
    c.header('ETag', etag)
    if (etagMatches(c.req.header('if-none-match'), etag)) {
      // Keep the Vary the full (possibly gzipped) response had, so caches
      // that refresh their stored copy from this 304 keep keying on it.
      c.header('Vary', 'Accept-Encoding', { append: true })
      return c.body(null, 304)
    }
    return c.html(html)
  }
  root.get('/', serveIndex)
  root.get('/index.html', serveIndex)

  root.use('*', serveStatic({ root: clientDist }))

  // Same conditions as Vite's SPA fallback: only for page loads, never for
  // requests that want something other than HTML.
  root.get('*', (c: Context, next: Next) => {
    const accept = c.req.header('accept')
    const wantsHtml =
      !accept || accept.includes('text/html') || accept.includes('*/*')
    if (c.req.path === '/favicon.ico' || !wantsHtml) return next()
    return serveIndex(c)
  })

  return root
}

// Vite's `defaultAllowedOrigins`.
const LOCALHOST_ORIGIN =
  /^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/

/** Same rules as Vite's `allowedHosts` check (host-validation-middleware). */
export function isHostAllowed(
  hostHeader: string | undefined,
  allowedHosts: string[]
) {
  if (hostHeader === undefined) return true
  if (/^(?:file|.+-extension):/i.test(hostHeader)) return true

  const host = hostHeader.trim()
  if (host.startsWith('[')) {
    const end = host.indexOf(']')
    return end > 0 && isIP(host.slice(1, end)) === 6
  }

  const [hostname = ''] = host.split(':')
  if (isIP(hostname) === 4) return true
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true

  return allowedHosts.some(
    (allowed) =>
      allowed === hostname ||
      (allowed.startsWith('.') &&
        (allowed.slice(1) === hostname || hostname.endsWith(allowed)))
  )
}

// Weak comparison, as If-None-Match requires: any listed tag (or `*`) matches.
function etagMatches(header: string | undefined, etag: string) {
  if (!header) return false
  const opaque = (tag: string) => tag.trim().replace(/^W\//, '')
  return header
    .split(',')
    .some((tag) => tag.trim() === '*' || opaque(tag) === opaque(etag))
}
