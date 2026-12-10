/** Colour checks for the palette: WCAG contrast, and how far apart two colours look with and without colour blindness. */

export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan'

// Machado, Oliveira & Fernandes (2009) at full severity, applied to linear RGB.
const MACHADO: Record<Exclude<Vision, 'normal'>, number[][]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

function linear(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const channel = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return [channel(0), channel(2), channel(4)]
}

function luminance(hex: string) {
  const [r, g, b] = linear(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

function oklab([r, g, b]: [number, number, number]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function seen(hex: string, vision: Vision): [number, number, number] {
  const rgb = linear(hex)
  if (vision === 'normal') return rgb
  const clamp = (c: number) => Math.min(1, Math.max(0, c))
  const row = (k: number) => {
    const m = MACHADO[vision][k] ?? [0, 0, 0]
    return clamp((m[0] ?? 0) * rgb[0] + (m[1] ?? 0) * rgb[1] + (m[2] ?? 0) * rgb[2])
  }
  return [row(0), row(1), row(2)]
}

/** OKLab distance ×100 as someone with that vision sees the pair: 15+ reads as different, under 8 starts to blur. */
export function deltaE(a: string, b: string, vision: Vision = 'normal') {
  const [p, q] = [oklab(seen(a, vision)), oklab(seen(b, vision))]
  return 100 * Math.hypot((p[0] ?? 0) - (q[0] ?? 0), (p[1] ?? 0) - (q[1] ?? 0), (p[2] ?? 0) - (q[2] ?? 0))
}
