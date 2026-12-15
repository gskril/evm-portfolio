import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { createProductionApp } from '../src/production-app'

let clientDist: string
let app: Hono

beforeAll(async () => {
  clientDist = await mkdtemp(path.join(tmpdir(), 'client-dist-'))
  await mkdir(path.join(clientDist, 'assets'))
  await writeFile(path.join(clientDist, 'index.html'), '<html>shell</html>')
  await writeFile(path.join(clientDist, 'favicon.svg'), '<svg></svg>')
  await writeFile(path.join(clientDist, 'assets', 'index-abc.js'), 'js')

  const api = new Hono()
    .get('/accounts', (c) => c.json({ route: 'accounts' }))
    .get('/dashboard', (c) => c.text('dashboard'))
    .get('/dashboard/static/*', (c) => c.text(`asset ${c.req.path}`))

  app = createProductionApp(api, clientDist)
})

afterAll(async () => {
  await rm(clientDist, { recursive: true, force: true })
})

test('strips the /api prefix before reaching the API', async () => {
  const res = await app.request('/api/accounts')
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ route: 'accounts' })
})

test('unknown API routes 404 instead of returning the SPA shell', async () => {
  const res = await app.request('/api/nope')
  expect(res.status).toBe(404)
})

test('serves bull-board under /api/dashboard and /dashboard', async () => {
  expect(await (await app.request('/api/dashboard')).text()).toBe('dashboard')
  expect(await (await app.request('/dashboard')).text()).toBe('dashboard')
  expect(await (await app.request('/dashboard/static/app.js')).text()).toBe(
    'asset /dashboard/static/app.js'
  )
  expect(await (await app.request('/api/dashboard/static/app.js')).text()).toBe(
    'asset /dashboard/static/app.js'
  )
})

test('serves built client files', async () => {
  const res = await app.request('/favicon.svg')
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('<svg></svg>')

  const asset = await app.request('/assets/index-abc.js')
  expect(asset.status).toBe(200)
  expect(asset.headers.get('cache-control')).toContain('immutable')
})

test('falls back to index.html for client-side routes', async () => {
  for (const route of ['/', '/accounts', '/portfolio/history']) {
    const res = await app.request(route)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('<html>shell</html>')
  }
})

test('missing hashed assets 404', async () => {
  const res = await app.request('/assets/missing.js')
  expect(res.status).toBe(404)
})

test('forwards the query string and method to the API', async () => {
  const api = new Hono().post('/echo', (c) => c.text(c.req.query('q') ?? ''))
  const res = await createProductionApp(api, clientDist).request(
    '/api/echo?q=hi',
    { method: 'POST' }
  )
  expect(await res.text()).toBe('hi')
})

test('does not treat /apiary as an API route', async () => {
  const res = await app.request('/apiary')
  expect(await res.text()).toBe('<html>shell</html>')
})
