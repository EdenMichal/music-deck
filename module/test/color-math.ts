/**
 * Colour sums for the palette tests: WCAG contrast, OKLab distance and the two mixes the stylesheet makes. Colours
 * are `#rrggbb`. The distance is the one DESIGN.md quotes for Calm Cyan: OKLab, times 100.
 */
type Rgb = [number, number, number];

const channels = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: Rgb): string => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** An sRGB channel (0 to 255) as linear light (0 to 1). */
const linear = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function oklab(hex: string): Rgb {
  const [r, g, b] = channels(hex).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** How far apart two colours look: their distance in OKLab, times 100. */
export function distance(a: string, b: string): number {
  const p = oklab(a), q = oklab(b);
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * `share` of `a` with the rest `b`, as CSS `color-mix(in srgb, a share, b)` makes it. It is also `a` at that opacity
 * drawn over an opaque `b`.
 */
export function mix(a: string, b: string, share: number): string {
  const [p, q] = [channels(a), channels(b)];
  return toHex(p.map((v, i) => v * share + q[i] * (1 - share)) as Rgb);
}
