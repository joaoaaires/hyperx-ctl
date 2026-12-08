/**
 * HyperX "Universal" protocol as used by the Pulsefire Haste 2 Wireless.
 * Pure encoders/decoders — no I/O. See docs/protocol/pulsefire-haste2-wireless.md.
 */
import type { RGB } from '../../model.js';

export const REPORT_LEN = 64;

export const REQ = {
  DEVICE: 0x10,
  PROFILE: 0x14,
  KEY_ASSIGN: 0x20,
  MACRO: 0x22,
  DPI: 0x32,
  BRIGHTNESS: 0x40,
  PRESET_LIGHT: 0x42,
  DIRECT_LIGHT: 0x44,
  BATTERY: 0x50,
  CONNECTION: 0x52,
} as const;

export const RSP = {
  ACK: 0xff,
  DEVICE: 0x11,
  PROFILE: 0x15,
  DPI: 0x33, // confirmed on hardware; not handled by NGENUITY
  BRIGHTNESS: 0x41,
  BATTERY: 0x51,
  CONNECTION: 0x53,
  NOTIFY: 0xfb,
} as const;

/** report:sub pairs we are allowed to send. Bootloader (0xF0), RF settings (0x54), 3-in-1 (0x70) are never listed. */
export const ALLOWED_COMMANDS: ReadonlySet<string> = new Set([
  '10:1', // get device info
  '10:2', // factory reset (only behind explicit --factory --yes)
  '14:2', // get running profile
  '20:1', '20:2', '20:5', // key assign header/page/reset
  '22:1', '22:2', '22:3', '22:7', // macro header/group/page/reset
  '32:1', '32:2', // set/get dpi
  '40:1', '40:2', // set/get brightness
  '42:2', // preset light (frame mode)
  '44:2', '44:3', '44:4', // direct light / frame header / frame page
  '50:2', // get battery
  '52:1', // get connection
]);

export const cmdKey = (report: number, sub: number) => `${report.toString(16)}:${sub}`;

export function universalPolicy(kind: 'feature' | 'output', data: Uint8Array): string | null {
  if (kind !== 'output') return 'o protocolo Universal só usa output reports';
  if (data.length !== REPORT_LEN) return `tamanho ${data.length} != ${REPORT_LEN}`;
  const report = data[0]!;
  const sub = data[1]!;
  if (sub & 0xc0) return 'sub-ID com bits de dispositivo-filho';
  if (!ALLOWED_COMMANDS.has(cmdKey(report, sub))) return `0x${report.toString(16)}/${sub} fora da allowlist`;
  return null;
}

export function req(report: number, sub: number): Uint8Array {
  const b = new Uint8Array(REPORT_LEN);
  b[0] = report;
  b[1] = sub;
  return b;
}

/** Profile bitmask: [] = live only (not persisted); [1] = onboard profile 1 → 0x0001. */
export function profileMask(profiles: readonly number[]): number {
  let m = 0;
  for (const p of profiles) m |= p > 8 ? (1 << (p - 9)) << 8 : 1 << (p - 1);
  return m;
}

const putMask = (b: Uint8Array, mask: number) => {
  b[2] = mask & 0xff;
  b[3] = mask >> 8;
};

// ---------------------------------------------------------------- queries

export const buildGetDeviceInfo = () => req(REQ.DEVICE, 1);
export const buildFactoryReset = () => req(REQ.DEVICE, 2);
export const buildGetBattery = () => req(REQ.BATTERY, 2);
export const buildGetConnection = () => req(REQ.CONNECTION, 1);
export const buildGetDpi = () => req(REQ.DPI, 2);

export interface Ack {
  reportId: number;
  subId: number;
  ok: boolean;
}

export function parseAck(b: Uint8Array): Ack | null {
  if (b[0] !== RSP.ACK || ((b[1] ?? 0) & 0x3f) !== 1) return null;
  return { reportId: b[14]!, subId: b[15]!, ok: b[16] === 0 };
}

export type ChargeState = 'discharging' | 'charging' | 'full' | 'error';

export function parseBattery(b: Uint8Array): { level: number; state: ChargeState } {
  const state: ChargeState = b[3] === 0 ? 'discharging' : b[3] === 1 ? 'charging' : b[3] === 2 ? 'full' : 'error';
  return { level: b[2]!, state };
}

/** byte 2 == 0 means the mouse is not linked (off, asleep or out of range). */
export const parseConnection = (b: Uint8Array) => ({ connected: b[2] !== 0 });

const le16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);

export interface DeviceInfo {
  vendorId: number;
  productId: number;
  firmware: string;
  secondaryProductId: number;
  secondaryFirmware: string;
  wireless: boolean;
  leds: number;
}

export function parseDeviceInfo(b: Uint8Array): DeviceInfo {
  return {
    vendorId: le16(b, 35),
    productId: le16(b, 41),
    firmware: le16(b, 43).toString(16).padStart(4, '0'),
    secondaryProductId: le16(b, 45),
    secondaryFirmware: le16(b, 47).toString(16).padStart(4, '0'),
    wireless: b[53]! >= 128,
    leds: b[54]!,
  };
}

// ---------------------------------------------------------------- DPI / polling

export const DPI_MIN = 50;
export const DPI_MAX = 26000;
export const DPI_STEP = 50;
export const MAX_DPI_STAGES = 5;

export const POLLING_CODES: Readonly<Record<number, number>> = { 1000: 0x08, 500: 0x10, 250: 0x20, 125: 0x40 };
export const POLLING_FROM_CODE: Readonly<Record<number, number>> = Object.fromEntries(
  Object.entries(POLLING_CODES).map(([hz, code]) => [code, Number(hz)]),
);

export interface DpiStage {
  dpi: number;
  color: RGB;
}

export interface DpiConfig {
  pollingHz: number;
  /** 0-based index of the active stage. */
  active: number;
  stages: DpiStage[];
}

/**
 * DPI block shared by SET (0x32/1, at offset 4 after the profile mask) and the GET answer
 * (0x33/2, at offset 2): polling, enabled-stage bitmask, active stage (0-based), then 5 bytes
 * per stage: LE16 dpi/50, R, G, B. Confirmed on hardware (fw 1100) by write + read-back;
 * factory stages read back as raw 4/8/16/32/64 = 200…3200 DPI, so there is no "−1" offset.
 */
function writeDpiBlock(b: Uint8Array, off: number, cfg: DpiConfig): void {
  const code = POLLING_CODES[cfg.pollingHz];
  if (code === undefined) throw new RangeError(`polling ${cfg.pollingHz}`);
  b[off] = code;
  b[off + 1] = profileMask(cfg.stages.map((_, i) => i + 1));
  b[off + 2] = cfg.active;
  cfg.stages.forEach((s, i) => {
    const o = off + 3 + i * 5;
    const raw = s.dpi / DPI_STEP;
    b[o] = raw & 0xff;
    b[o + 1] = raw >> 8;
    b[o + 2] = s.color[0];
    b[o + 3] = s.color[1];
    b[o + 4] = s.color[2];
  });
}

export function buildSetDpi(cfg: DpiConfig, mask: number): Uint8Array {
  const b = req(REQ.DPI, 1);
  putMask(b, mask);
  writeDpiBlock(b, 4, cfg);
  return b;
}

/** The 0x33/2 answer the mouse gives for a given configuration (tests and dry-run). */
export function buildDpiReport(cfg: DpiConfig): Uint8Array {
  const b = req(RSP.DPI, 2);
  writeDpiBlock(b, 2, cfg);
  return b;
}

/**
 * Parses the 0x33/2 answer. Only enabled stages are returned (the mouse may keep more stored —
 * factory: 5 stored, 4 enabled). Returns null when the report does not look like a DPI block.
 */
export function parseDpi(b: Uint8Array): DpiConfig | null {
  const pollingHz = POLLING_FROM_CODE[b[2]!];
  const enabled = b[3]!;
  if (pollingHz === undefined || enabled === 0) return null;
  const stages: DpiStage[] = [];
  for (let i = 0; i < 8 && enabled & (1 << i); i++) {
    const o = 5 + i * 5;
    if (o + 4 >= b.length) break;
    const dpi = le16(b, o) * DPI_STEP;
    if (dpi < DPI_MIN || dpi > DPI_MAX) return null;
    stages.push({ dpi, color: [b[o + 2]!, b[o + 3]!, b[o + 4]!] });
  }
  if (stages.length === 0 || b[4]! >= stages.length) return null;
  return { pollingHz, active: b[4]!, stages };
}

// ---------------------------------------------------------------- lighting

export function buildSetBrightness(pct: number, mask: number): Uint8Array {
  const b = req(REQ.BRIGHTNESS, 1);
  putMask(b, mask);
  b[4] = Math.floor((255 * pct) / 100);
  return b;
}

/** Ephemeral colour for the single LED (what NGENUITY streams for live effects). */
export function buildDirectLight(color: RGB): Uint8Array {
  const b = req(REQ.DIRECT_LIGHT, 2);
  b[2] = 0; // page
  b[4] = color[0];
  b[5] = color[1];
  b[6] = color[2];
  return b;
}

export const MAX_FRAMES = 120;
export const FRAME_MODE = 6;

/** Onboard animation: header + one page per frame (1 LED) + preset-light(frame mode). */
export function buildFrameUpload(frames: readonly RGB[], mask: number, intervalMs: number): Uint8Array[] {
  if (frames.length < 1 || frames.length > MAX_FRAMES) throw new RangeError(`frames ${frames.length}`);
  const out: Uint8Array[] = [];
  const h = req(REQ.DIRECT_LIGHT, 3);
  h[2] = frames.length;
  h[3] = frames.length & 0xff; // pages total = frames × ceil(1 LED / 20)
  h[4] = frames.length >> 8;
  h[5] = mask & 0xff;
  h[6] = mask >> 8;
  out.push(h);
  frames.forEach((c, i) => {
    const p = req(REQ.DIRECT_LIGHT, 4);
    p[2] = i & 0xff;
    p[3] = i >> 8;
    p[4] = c[0];
    p[5] = c[1];
    p[6] = c[2];
    out.push(p);
  });
  const pl = req(REQ.PRESET_LIGHT, 2);
  putMask(pl, mask);
  pl[4] = FRAME_MODE;
  pl[5] = intervalMs & 0xff;
  pl[6] = intervalMs >> 8;
  out.push(pl);
  return out;
}

// ---------------------------------------------------------------- buttons / macros

export const BUTTONS = { left: 0x01, right: 0x02, middle: 0x04, back: 0x08, forward: 0x10, dpi: 0x20 } as const;
export type ButtonName = keyof typeof BUTTONS;

export const FN = { DEFAULT: 0, MOUSE: 1, KEYBOARD: 2, CONSUMER: 3, EXTRA: 4 } as const;
export const MOUSE_SECTION = { CLICK: 1, DOUBLE: 2, WHEEL: 3 } as const;
export const EXTRA = { DISABLE: 0, DPI_UP: 1, DPI_DOWN: 2, DPI_CYCLE_UP: 3, DPI_CYCLE_DOWN: 4, DPI_CLUTCH: 5 } as const;

/** 4-byte key definition: [function, source, dest, extra]. */
export type KeyEntry = readonly [number, number, number, number];

export const LAYER_BASE = 1;
export const KEYS_PER_PAGE = 15;

export function buildKeyAssignReset(mask: number, eraseMcu: boolean): Uint8Array {
  const b = req(REQ.KEY_ASSIGN, 5);
  putMask(b, mask);
  b[4] = eraseMcu ? 1 : 0;
  return b;
}

export function buildKeyAssign(entries: readonly KeyEntry[], mask: number, layer = LAYER_BASE): Uint8Array[] {
  const out = [buildKeyAssignReset(mask, false)];
  if (entries.length === 0) return out;
  const pages = Math.floor(entries.length / KEYS_PER_PAGE) + 1;
  const h = req(REQ.KEY_ASSIGN, 1);
  putMask(h, mask);
  h[4] = pages;
  h[5] = layer;
  h[6] = entries.length;
  out.push(h);
  for (let p = 0; p < pages; p++) {
    const b = req(REQ.KEY_ASSIGN, 2);
    b[2] = p;
    entries.slice(p * KEYS_PER_PAGE, (p + 1) * KEYS_PER_PAGE).forEach((e, i) => b.set(e, 4 + i * 4));
    out.push(b);
  }
  return out;
}

export const TRIGGER = { KEYBOARD: 0x30, MOUSE: 0x10, WHEEL: 0x20 } as const;
export const PRESSED = 0x80;
export const PLAY = { ONCE: 0, TIMES: 1, TOGGLE: 2, WHILE_HELD: 3 } as const;

export interface MacroActionBytes {
  code: number;
  trigger: number; // TRIGGER.* (without the pressed bit)
  pressed: boolean;
  delayMs: number;
}

export interface MacroGroup {
  source: number; // BUTTONS.*
  play: number; // PLAY.*
  repeat: number;
  actions: readonly MacroActionBytes[];
}

export const MAX_MACRO_ACTIONS = 255;

export function buildMacroReset(mask: number, eraseMcu: boolean): Uint8Array {
  const b = req(REQ.MACRO, 7);
  putMask(b, mask);
  b[4] = eraseMcu ? 1 : 0;
  return b;
}

export function buildMacroAssign(groups: readonly MacroGroup[], mask: number, layer = LAYER_BASE): Uint8Array[] {
  const out = [buildMacroReset(mask, false)];
  if (groups.length === 0) return out;
  const h = req(REQ.MACRO, 1);
  putMask(h, mask);
  h[4] = groups.length;
  h[5] = layer;
  out.push(h);
  groups.forEach((g, gi) => {
    const pages = Math.ceil(g.actions.length / KEYS_PER_PAGE);
    const gb = req(REQ.MACRO, 2);
    gb[2] = gi;
    gb[3] = pages;
    gb[4] = g.actions.length;
    gb[5] = gi; // group id
    gb[6] = g.source;
    gb[7] = g.play;
    gb[8] = g.repeat;
    out.push(gb);
    for (let p = 0; p < pages; p++) {
      const b = req(REQ.MACRO, 3);
      b[2] = p;
      g.actions.slice(p * KEYS_PER_PAGE, (p + 1) * KEYS_PER_PAGE).forEach((a, i) => {
        const o = 4 + i * 4;
        b[o] = a.code;
        b[o + 1] = a.trigger | (a.pressed ? PRESSED : 0);
        b[o + 2] = a.delayMs & 0xff;
        b[o + 3] = a.delayMs >> 8;
      });
      out.push(b);
    }
  });
  return out;
}
