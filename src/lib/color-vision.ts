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
  const digits = hex.replace('#', '')
  const channel = (i: number) => {
    const level = parseInt(digits.slice(i, i + 2), 16) / 255
    return level <= 0.04045 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4
  }
  return [channel(0), channel(2), channel(4)]
}

function luminance(hex: string) {
  const [red, green, blue] = linear(hex)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string) {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

function oklab([red, green, blue]: [number, number, number]) {
  const longCone = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const mediumCone = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const shortCone = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
  return [
    0.2104542553 * longCone + 0.793617785 * mediumCone - 0.0040720468 * shortCone,
    1.9779984951 * longCone - 2.428592205 * mediumCone + 0.4505937099 * shortCone,
    0.0259040371 * longCone + 0.7827717662 * mediumCone - 0.808675766 * shortCone,
  ]
}

function seen(hex: string, vision: Vision): [number, number, number] {
  const rgb = linear(hex)
  if (vision === 'normal') return rgb
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const row = (channelIndex: number) => {
    const weights = MACHADO[vision][channelIndex] ?? [0, 0, 0]
    return clamp((weights[0] ?? 0) * rgb[0] + (weights[1] ?? 0) * rgb[1] + (weights[2] ?? 0) * rgb[2])
  }
  return [row(0), row(1), row(2)]
}

/** OKLab distance ×100 as someone with that vision sees the pair: 15+ reads as different, under 8 starts to blur. */
export function deltaE(a: string, b: string, vision: Vision = 'normal') {
  const [labA, labB] = [oklab(seen(a, vision)), oklab(seen(b, vision))]
  return 100 * Math.hypot((labA[0] ?? 0) - (labB[0] ?? 0), (labA[1] ?? 0) - (labB[1] ?? 0), (labA[2] ?? 0) - (labB[2] ?? 0))
}
