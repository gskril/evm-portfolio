import path from 'node:path'

import { app } from './app'
import { createProductionApp } from './production-app'

// Production entry point: serves the API, bull-board and the built client from
// one Bun server. Local development keeps using `index.ts` behind Vite.
const clientDist =
  process.env.CLIENT_DIST_DIR ??
  path.resolve(import.meta.dir, '../../client/dist')

const port = Number(process.env.PORT ?? 8580)

console.log(`Serving ${clientDist} and the API on port ${port}`)

export default {
  port,
  hostname: '0.0.0.0',
  development: false,
  fetch: createProductionApp(app, clientDist).fetch,
}
