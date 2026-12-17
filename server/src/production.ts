import path from 'node:path'

import { app } from './app'
import { createProductionApp } from './production-app'

// Production entry point: serves the API, bull-board and the built client from
// one Bun server. Local development keeps using `index.ts` behind Vite.
const clientDist =
  process.env.CLIENT_DIST_DIR ??
  path.resolve(import.meta.dir, '../../client/dist')

const port = Number(process.env.PORT ?? 8580)

// Hostnames (comma-separated, `.example.com` for subdomains) the app may be
// reached at besides IPs and localhost, e.g. behind a reverse proxy. The Vite
// variable is still read so existing deployments keep working.
const allowedHosts = [
  process.env.ALLOWED_HOSTS,
  process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS,
]
  .flatMap((value) => value?.split(',') ?? [])
  .map((host) => host.trim())
  .filter(Boolean)

console.log(`Serving ${clientDist} and the API on port ${port}`)

export default {
  port,
  hostname: '0.0.0.0',
  development: false,
  // Handlers that call RPC (adding an account by ENS name, adding a token)
  // can outlast Bun's 10s default while viem retries a slow node. Let them
  // finish instead of dropping the connection.
  idleTimeout: 120,
  fetch: createProductionApp(app, clientDist, { allowedHosts }).fetch,
}
