// The one palette the spot illustrations in public/illustrations may use, and
// the light -> dark swap that builds each *.dark.svg twin. Shared by
// scripts/build-dark-illustrations.mjs (writes the twins) and
// src/components/ui/illustrations.test.ts (checks nobody drifted off-palette or
// forgot to regenerate).
//
// The look: wobbly navy ink lines over flat, solid pastel fills that sit fully
// inside the lines. No grain, no stipple, no off-register misprint.

/**
 * Every hex a light illustration may use, by role. Pastels are soft but not
 * washed out, so a fill still reads at icon size (w-16) on a white card.
 */
export const LIGHT = {
  ink: '#1c2550', // all linework
  paper: '#fffdf9', // real paper areas: coin rims, the padlock shackle, the map pin dot
  cream: '#fbf3e5', // receipts, labels, the compass face
  peach: '#f5c6b0', // the warm fill (was brand copper)
  periwinkle: '#c5c6f7', // the cool fill (was brand indigo)
  pistachio: '#e3f2a6', // highlights and greenery (was lime)
  powder: '#cddcf8', // sky and water
  mist: '#e7edff', // glass
  lavender: '#d0d1fa', // the hero corner's second pill
  glint: '#ffffff', // glints; stays white in the dark too
}

/**
 * The mini ORORA mark inside card.svg is the logo, so it keeps the real brand
 * copper instead of turning peach. It is written one step off the old
 * illustration copper (#d98b6c) on purpose, so a find-and-replace of the old
 * palette can never catch it.
 */
export const BRAND_COPPER = '#d98b6d'

/**
 * Light -> dark. Lines turn to chalk, paper sinks to just off the dark card,
 * and each pastel becomes a dusky mid-tone: literal pastels on navy would glare
 * and swallow the chalk linework. #ffffff is deliberately absent, so a glint
 * stays white in both themes.
 */
export const DARK = {
  [LIGHT.ink]: '#e4e8f6',
  [LIGHT.paper]: '#1a2140',
  [LIGHT.cream]: '#2b3354',
  [LIGHT.peach]: '#c99a87',
  [LIGHT.periwinkle]: '#8a8ed8',
  [LIGHT.pistachio]: '#b6c77e',
  [LIGHT.powder]: '#4f5f9c',
  [LIGHT.mist]: '#2a3570',
  [LIGHT.lavender]: '#4a4f9e',
  [BRAND_COPPER]: '#e09477', // the dark theme's --color-brand-copper
}

/**
 * The hero corner is a large shape on the page itself rather than a spot on a
 * card, so even the dusky fills would glare on #0b1020. Its fills drop a
 * further step.
 */
export const OVERRIDES = {
  'hero-corner': {
    [LIGHT.peach]: '#5e4b57',
    [LIGHT.lavender]: '#32386f',
    [LIGHT.ink]: '#c9d0ea',
  },
}

/**
 * The dark twin of one light illustration: a single-pass hex swap (so a swapped
 * colour is never swapped again), plus a GENERATED note after the <svg> tag.
 * Pure, so the test can rebuild every twin and compare it with the file on disk.
 */
export function toDark(name, svg) {
  const map = { ...DARK, ...OVERRIDES[name] }
  const pattern = new RegExp(Object.keys(map).join('|'), 'gi')
  return svg
    .replace(pattern, (hex) => map[hex.toLowerCase()] ?? hex)
    .replace(/(<svg[^>]*>)/, `$1\n  <!-- GENERATED from ${name}.svg by scripts/build-dark-illustrations.mjs. Do not edit. -->`)
}
