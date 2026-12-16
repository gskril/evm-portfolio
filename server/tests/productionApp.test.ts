import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { createProductionApp } from '../src/production-app'

let clientDist: string
let app: Hono

beforeAll(async () => {
  clientDist = await mkdtemp(path.join(tmpdir(), 'client-dist-'))
  await writeFile(path.join(clientDist, 'index.html'), '<html>shell</html>')

  const api = new Hono()
    .post('/accounts', (c) => c.text(`accounts ${c.req.query('q')}`))
    .get('/dashboard/static/*', (c) => c.text(`asset ${c.req.path}`))

  app = createProductionApp(api, clientDist)
})

afterAll(async () => {
  await rm(clientDist, { recursive: true, force: true })
})

test('forwards /api requests with the prefix stripped, like the Vite proxy', async () => {
  const res = await app.request('/api/accounts?q=1', { method: 'POST' })
  expect(await res.text()).toBe('accounts 1')

  // Unknown API routes must not fall through to the SPA shell.
  expect((await app.request('/api/nope')).status).toBe(404)
})

test('serves bull-board at /dashboard and at /api/dashboard', async () => {
  // bull-board's <base href> is /dashboard/, and the UI links to /api/dashboard.
  for (const url of ['/dashboard/static/a.js', '/api/dashboard/static/a.js']) {
    expect(await (await app.request(url)).text()).toBe(
      'asset /dashboard/static/a.js'
    )
  }
})

test('serves index.html for client-side routes', async () => {
  const res = await app.request('/accounts')
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('<html>shell</html>')
})
