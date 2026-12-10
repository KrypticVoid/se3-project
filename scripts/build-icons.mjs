// Draws the favicon and app icons from the logo's mark (src/components/brand/logo-shapes.ts) with pnpm icons.
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { CURVE, CURVE_DOT, MARK_BOX, MARK_TRANSFORM, RAYS, SPARKS } from '../src/components/brand/logo-shapes.ts'

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))

// The mark as the logo draws it, in the dark logo file's greys so it holds on any tab bar.
const FULL = {
  rays: RAYS,
  width: 12,
  line: 9,
  dot: CURVE_DOT.r,
  sparks: SPARKS,
  fade: [[0, '#bdbdbd', 1], [0.4, '#8f8f8f', 0.9], [0.7, '#6b6b6b', 0.4], [1, '#6b6b6b', 0]],
}

// Tabs show the favicon at 16–32px, where eleven thin rays blur: five broad ones, a heavier line, no sparkles.
const BOLD = {
  rays: [
    [96.5, 196, 96],
    [142.25, 150, 131],
    [188, 104, 146],
    [233.75, 66, 152.5],
    [279.5, 44, 164],
  ],
  width: 24,
  line: 16,
  dot: 15,
  sparks: [],
  fade: [[0, '#d4d4d4', 1], [0.6, '#a3a3a3', 0.85], [1, '#8f8f8f', 0.35]],
}

function mark({ rays, width, line, dot, sparks, fade }) {
  const stops = fade.map(([offset, color, opacity]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`)
  return `<svg viewBox="${MARK_BOX}" overflow="visible">
  <defs><linearGradient id="ray" x1="0" y1="1" x2="0" y2="0">${stops.join('')}</linearGradient></defs>
  <g transform="${MARK_TRANSFORM}">
  ${rays.map(([x, y, height]) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${width / 2}" fill="url(#ray)"/>`).join('')}
  <path d="${CURVE}" fill="none" stroke="#f5f5f5" stroke-width="${line}" stroke-linecap="round"/>
  <circle cx="${CURVE_DOT.cx}" cy="${CURVE_DOT.cy}" r="${dot}" fill="#f5f5f5"/>
  ${sparks.map((d) => `<path d="${d}" fill="#d4d4d4"/>`).join('')}</g></svg>`
}

const SKY = `
  <linearGradient id="sky" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#161e44"/><stop offset="1" stop-color="#0b1020"/>
  </linearGradient>
  <radialGradient id="glow" cx="30" cy="10" r="28" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#6edebd" stop-opacity=".3"/><stop offset=".55" stop-color="#7a92ff" stop-opacity=".12"/><stop offset="1" stop-color="#7a92ff" stop-opacity="0"/>
  </radialGradient>`

/** `corner`: 0 when the platform rounds it; `scale`: how much of the tile's height the mark spans (maskable: safe zone). */
function icon({ corner, scale, cut = FULL }) {
  const size = 48 * scale
  const offset = (48 - size) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs>${SKY}</defs>
  <rect width="48" height="48" rx="${corner}" fill="url(#sky)"/><rect width="48" height="48" rx="${corner}" fill="url(#glow)"/>
  ${mark(cut).replace('<svg ', `<svg x="${offset}" y="${offset}" width="${size}" height="${size}" `)}</svg>`
}

const FAVICON = icon({ corner: 11, scale: 0.74, cut: BOLD })
const TILE = icon({ corner: 11, scale: 0.68 })
const FULL_BLEED = icon({ corner: 0, scale: 0.64 })
const MASKABLE = icon({ corner: 0, scale: 0.54 })

const files = [
  { name: 'favicon-32.png', svg: FAVICON, size: 32 },
  { name: 'icon-192.png', svg: TILE, size: 192 },
  { name: 'icon-512.png', svg: TILE, size: 512 },
  { name: 'icon-maskable-512.png', svg: MASKABLE, size: 512 },
  // iOS rounds the corners itself and shows transparent ones black.
  { name: 'apple-touch-icon.png', svg: FULL_BLEED, size: 180 },
]

await writeFile(`${publicDir}favicon.svg`, `${FAVICON.replace(/\n\s*/g, '')}\n`)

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
