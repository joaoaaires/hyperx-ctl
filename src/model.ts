export type RGB = readonly [number, number, number];

export function parseColor(input: string): RGB {
  const s = input.trim();
  const hex = /^#?([0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  const parts = s.split(',').map((p) => Number(p.trim()));
  if (parts.length === 3 && parts.every((p) => Number.isInteger(p) && p >= 0 && p <= 255)) {
    return [parts[0]!, parts[1]!, parts[2]!];
  }
  throw new RangeError(`cor inválida "${input}" (use #RRGGBB ou R,G,B com 0–255)`);
}

export const colorHex = (c: RGB) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

export const DEFAULT_PALETTE: readonly RGB[] = [
  [255, 0, 0],
  [255, 0, 255],
  [0, 255, 0],
  [255, 255, 0],
  [0, 0, 255],
];
