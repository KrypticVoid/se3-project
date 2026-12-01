// Shared by build-dark-illustrations.mjs and the off-palette guard test (illustrations.test.ts).

/** Pastels are soft but not washed out, so a fill still reads at icon size (w-16) on a white card. */
export const LIGHT = {
  ink: '#1c2550', // all linework
  paper: '#fffdf9', // real paper areas: coin rims, the padlock shackle, the map pin dot
  cream: '#fbf3e5', // receipts, labels, the compass face
  peach: '#f5c6b0', // the warm fill
  periwinkle: '#c5c6f7', // the cool fill
  pistachio: '#e3f2a6', // highlights and greenery
  powder: '#cddcf8', // sky and water
  mist: '#e7edff', // glass
  lavender: '#d0d1fa', // the hero corner's second pill
  glint: '#ffffff', // glints; stays white in the dark too
}

// The logo inside card.svg keeps the real brand copper, one step off the old illustration copper
// (#d98b6c) so a find-and-replace of the old palette can never catch it.
export const BRAND_COPPER = '#d98b6d'

// Literal pastels on navy would glare and swallow the chalk lines, so each turns dusky. #ffffff is
// absent, so glints stay white.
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

// The hero corner is a large shape on the page, where even the dusky fills would glare on #0b1020.
export const OVERRIDES = {
  'hero-corner': {
    [LIGHT.peach]: '#5e4b57',
    [LIGHT.lavender]: '#32386f',
    [LIGHT.ink]: '#c9d0ea',
  },
}

/** One pass, so a swapped colour is never swapped again; pure, so the test can rebuild every twin. */
export function toDark(name, svg) {
  const map = { ...DARK, ...OVERRIDES[name] }
  const pattern = new RegExp(Object.keys(map).join('|'), 'gi')
  return svg
    .replace(pattern, (hex) => map[hex.toLowerCase()] ?? hex)
    .replace(/(<svg[^>]*>)/, `$1\n  <!-- GENERATED from ${name}.svg by scripts/build-dark-illustrations.mjs. Do not edit. -->`)
}
