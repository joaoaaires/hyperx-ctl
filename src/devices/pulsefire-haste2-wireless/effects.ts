/**
 * The Haste 2 Wireless has no firmware effect used by NGENUITY: animations are uploaded as
 * frames (max 120, played at a fixed interval). These generators produce those frames.
 */
import type { RGB } from '../../model.js';
import { MAX_FRAMES } from './protocol.js';

export const MOUSE_EFFECTS = ['solid', 'breathing', 'cycle'] as const;
export type MouseEffect = (typeof MOUSE_EFFECTS)[number];

export const FRAME_INTERVAL_MS = 50; // 20 fps, as NGENUITY

/** speed 1 (slow, 6 s period) .. 5 (fast, 2 s period) */
const periodFrames = (speed: number) => [120, 100, 80, 60, 40][speed - 1] ?? 80;

export function effectFrames(effect: MouseEffect, color: RGB, speed: number): RGB[] {
  if (effect === 'solid') return [color];
  const n = Math.min(MAX_FRAMES, periodFrames(speed));
  const frames: RGB[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    if (effect === 'breathing') {
      const k = (1 - Math.cos(2 * Math.PI * t)) / 2; // 0 → 1 → 0
      frames.push([Math.round(color[0] * k), Math.round(color[1] * k), Math.round(color[2] * k)]);
    } else {
      frames.push(hsvToRgb(t * 360, 1, 1));
    }
  }
  return frames;
}

export function hsvToRgb(h: number, s: number, v: number): RGB {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
