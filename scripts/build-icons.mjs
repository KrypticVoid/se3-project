// Draws ORORA's favicon and app icons from one geometry: pnpm icons
// The mark is src/components/brand/OroraMark.tsx; keep the two in step. Writes public/favicon.svg and
// renders the PNGs with Playwright's Chromium (set PLAYWRIGHT_CHROMIUM_PATH to use one already installed).
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))

// The mark on a night-sky tile, in the dark theme's brand colours so it holds on any tab bar.
const MARK = `
  <linearGradient id="ring" x1="8" y1="40" x2="40" y2="8" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#45d6a5"/><stop offset=".5" stop-color="#7f86ff"/><stop offset="1" stop-color="#b994ff"/>
  </linearGradient>`
const MARK_SHAPES = `
  <circle cx="24" cy="24" r="17" fill="none" stroke="url(#ring)" stroke-width="5.5"/>
  <path d="M13.5 29c3.5 0 5-6 9-6s3.5 5 7.5 4c2.5-.6 3.5-5 4.5-7.5" fill="none" stroke="#e09477" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`
const SKY = `
  <linearGradient id="sky" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#161e44"/><stop offset="1" stop-color="#0b1020"/>
  </linearGradient>
  <radialGradient id="glow" cx="30" cy="10" r="28" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#6edebd" stop-opacity=".3"/><stop offset=".55" stop-color="#7a92ff" stop-opacity=".12"/><stop offset="1" stop-color="#7a92ff" stop-opacity="0"/>
  </radialGradient>`

/**
 * `corner`: the tile's corner radius (0 for full-bleed icons the platform rounds or masks itself).
 * `scale`: how much of the tile the mark spans; maskable icons keep it inside the central safe zone.
 */
function icon({ corner, scale }) {
  const offset = (48 - 48 * scale) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs>${SKY}${MARK}</defs>
  <rect width="48" height="48" rx="${corner}" fill="url(#sky)"/><rect width="48" height="48" rx="${corner}" fill="url(#glow)"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${MARK_SHAPES}</g></svg>`
}

const TILE = icon({ corner: 11, scale: 0.78 })
const FULL_BLEED = icon({ corner: 0, scale: 0.72 })
const MASKABLE = icon({ corner: 0, scale: 0.58 })

const files = [
  { name: 'favicon-32.png', svg: TILE, size: 32 },
  { name: 'icon-192.png', svg: TILE, size: 192 },
  { name: 'icon-512.png', svg: TILE, size: 512 },
  { name: 'icon-maskable-512.png', svg: MASKABLE, size: 512 },
  // iOS rounds the corners itself and shows transparent ones black.
  { name: 'apple-touch-icon.png', svg: FULL_BLEED, size: 180 },
]

await writeFile(`${publicDir}favicon.svg`, `${TILE.replace(/\n\s*/g, '')}\n`)

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH
const browser = await chromium.launch(executablePath ? { executablePath } : {})
try {
  const page = await browser.newPage()
  for (const { name, svg, size } of files) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
    await page.screenshot({ path: `${publicDir}${name}`, omitBackground: true })
  }
} finally {
  await browser.close()
}
console.log(`Wrote favicon.svg and ${files.length} PNG icons to public/`)
