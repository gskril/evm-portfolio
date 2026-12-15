import { type Context, Hono } from 'hono'
import { serveStatic } from 'hono/bun'

/**
 * Wraps the API app so a single Bun server can serve the whole application in
 * production, mirroring the routing the Vite dev server proxy does locally:
 *
 * - `/api/*` → the API app with the `/api` prefix stripped
 * - `/dashboard/*` → the API app unchanged (bull-board's UI and assets)
 * - everything else → the built client, falling back to `index.html` so
 *   client-side routes work on reload
 */
export function createProductionApp(api: Hono, clientDist: string) {
  const root = new Hono()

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

  root.use('*', serveStatic({ root: clientDist }))
  root.get('*', serveStatic({ root: clientDist, path: 'index.html' }))

  return root
}
