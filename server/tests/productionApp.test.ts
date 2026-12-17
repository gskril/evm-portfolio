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
    .post('/accounts', async (c) =>
      c.text(`accounts ${c.req.query('q')} ${(await c.req.json()).name}`)
    )
    .get('/dashboard/static/*', (c) => c.text(`asset ${c.req.path}`))

  app = createProductionApp(api, clientDist, { allowedHosts: ['.home.lan'] })
})

afterAll(async () => {
  await rm(clientDist, { recursive: true, force: true })
})

test('forwards /api requests with the prefix stripped, like the Vite proxy', async () => {
  const res = await app.request('/api/accounts?q=1', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'a' }),
  })
  expect(await res.text()).toBe('accounts 1 a')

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

test('serves index.html for client-side routes, uncached', async () => {
  const res = await app.request('/accounts')
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toBe('no-cache')
  expect(await res.text()).toBe('<html>shell</html>')

  const json = await app.request('/accounts', {
    headers: { accept: 'application/json' },
  })
  expect(json.status).toBe(404)
})

test('only answers to allowed hosts and localhost origins', async () => {
  const status = async (host: string) =>
    (await app.request('/api/nope', { headers: { host } })).status
  expect(await status('evil.example')).toBe(403)
  expect(await status('portfolio.home.lan')).toBe(404)
  expect(await status('192.168.1.10:8580')).toBe(404)
  expect(await status('localhost:8580')).toBe(404)

  // Cross-origin reads only from localhost pages, like Vite's default.
  const allowOrigin = async (origin: string) =>
    (await app.request('/api/nope', { headers: { origin } })).headers.get(
      'access-control-allow-origin'
    )
  expect(await allowOrigin('http://localhost:3000')).toBe(
    'http://localhost:3000'
  )
  expect(await allowOrigin('https://evil.example')).toBeNull()
})
