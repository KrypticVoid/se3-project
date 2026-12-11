// Bytes a first visit downloads, page by page, against a running build (pnpm build, then node .output/server/index.mjs).
// BASE=http://localhost:3000 pnpm measure:transfer [rows.json]
//
// From Chrome's own network events. A response the server already compressed counts as sent; any other text
// counts as Brotli quality 4, about what Cloudflare (in front of Render) uses on the fly. Cache hits count nothing.
import { writeFileSync } from 'node:fs'
import { brotliCompressSync, constants } from 'node:zlib'
import { chromium } from '@playwright/test'

const BASE = process.env.BASE ?? 'http://localhost:3000'
const COMPRESSIBLE = /text\/|javascript|json|svg|xml|css|manifest/
const CLOUDFLARE_QUALITY = 4

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {})
const context = await browser.newContext({ viewport: { width: 1389, height: 868 } })
const page = await context.newPage()
const network = await context.newCDPSession(page)
await network.send('Network.enable')

let step = 'landing'
const responses = new Map()
const servedFromCache = new Set()
const reading = []
const rows = []

network.on('Network.requestServedFromCache', ({ requestId }) => servedFromCache.add(requestId))
network.on('Network.responseReceived', ({ requestId, response }) => {
  const headers = Object.fromEntries(Object.entries(response.headers).map(([name, value]) => [name.toLowerCase(), value]))
  responses.set(requestId, {
    step,
    url: response.url,
    type: response.mimeType,
    encoding: headers['content-encoding'],
    length: Number(headers['content-length']),
    cached: response.fromDiskCache || response.fromPrefetchCache,
  })
})
network.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
  const response = responses.get(requestId)
  if (!response || response.url.startsWith('data:')) return
  reading.push(
    (async () => {
      const cached = response.cached || servedFromCache.has(requestId)
      let raw = 0
      let sent = 0
      if (!cached) {
        try {
          const { body, base64Encoded } = await network.send('Network.getResponseBody', { requestId })
          const bytes = Buffer.from(body, base64Encoded ? 'base64' : 'utf8')
          raw = bytes.length
          if (response.encoding) sent = response.length || encodedDataLength
          else if (COMPRESSIBLE.test(response.type) && raw > 0) sent = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: CLOUDFLARE_QUALITY } }).length
          else sent = raw
        } catch {
          raw = sent = encodedDataLength
        }
      }
      const url = new URL(response.url)
      rows.push({ step: response.step, path: url.pathname + url.search, type: response.type, cached, raw, sent })
    })(),
  )
})

const settle = async (milliseconds = 2500) => {
  await page.waitForTimeout(milliseconds)
  await Promise.all(reading.splice(0))
}

await page.goto(`${BASE}/`)
await page.getByRole('button', { name: 'Use demo account' }).waitFor()
await settle()

step = 'sign-in'
await page.getByRole('button', { name: 'Use demo account' }).click()
const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
if (await signIn.isVisible().catch(() => false)) await signIn.click()
await page.waitForURL(/\/dashboard$/, { timeout: 30_000 })
await page.getByRole('heading', { level: 1 }).waitFor()
await settle(4000)

for (const [name, link] of [
  ['transactions', /^Transactions$/],
  ['budgets', /^Budgets/],
  ['accounts', /^Accounts$/],
  ['overview', /^Overview$/],
]) {
  step = name
  await page.getByRole('link', { name: link }).first().click()
  await settle()
}

step = 'reload'
await page.reload()
await page.getByRole('heading', { level: 1 }).waitFor()
await settle(4000)
await browser.close()

if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(rows, null, 1))
const kilobytes = (list, key) => (list.reduce((total, row) => total + row[key], 0) / 1024).toFixed(1)
const line = (name, list) =>
  console.log(name.padEnd(13), String(list.length).padStart(9), String(list.filter((row) => row.cached).length).padStart(7), kilobytes(list, 'raw').padStart(10), kilobytes(list, 'sent').padStart(10))
console.log('step           requests  cached     raw KB    sent KB')
for (const name of [...new Set(rows.map((row) => row.step))]) line(name, rows.filter((row) => row.step === name))
line('total', rows)
