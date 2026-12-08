/**
 * HyperX Alloy MKW100 feature-report protocol. Pure encoders — no I/O.
 * See docs/protocol/alloy-mkw100.md.
 */
import { DEFAULT_PALETTE, type RGB } from '../../model.js';

export const FEATURE_LEN = 65; // report ID 0 + 64 bytes

export const CMD = {
  END: 0x02,
  DEVICE_INFO: 0x05,
  KEYMATRIX: 0x08,
  LIGHTING: 0x0a,
  MACRO: 0x0c,
  APPLY_KEYMATRIX: 0x12,
  APPLY_MACRO: 0x13,
  UNLOCK: 0xab,
  KEEPALIVE: 0xe0,
} as const;

export const ALLOWED_CMDS: ReadonlySet<number> = new Set(Object.values(CMD));

/** One feature report plus how to pace / verify it. */
export interface Step {
  data: Uint8Array;
  /** Wait this long after sending (ms). */
  delayMs: number;
  /** Verify ACK for this command byte after the delay (rsp[2]==cmd && rsp[4]==1). */
  ack?: number;
}

export function blank(): Uint8Array {
  return new Uint8Array(FEATURE_LEN);
}

export function command(cmd: number, arg9?: number): Uint8Array {
  const b = blank();
  b[1] = 0x04;
  b[2] = cmd;
  if (arg9 !== undefined) b[9] = arg9;
  return b;
}

const cmdStep = (cmd: number, delayMs = 10, arg9?: number): Step => ({ data: command(cmd, arg9), delayMs, ack: cmd });

export function terminator(): Uint8Array {
  const b = blank();
  b[63] = 0xaa;
  b[64] = 0x55;
  return b;
}

export const isAck = (rsp: Uint8Array, cmd: number) => rsp[2] === cmd && rsp[4] === 1;

// ---------------------------------------------------------------- allowlist (stateful)

/**
 * Allows command frames from ALLOWED_CMDS and, after a "begin" command, exactly the
 * number of data pages that command announces. Anything else is refused.
 */
export function createMkw100Policy() {
  let pagesLeft = 0;
  return (kind: 'feature' | 'output', d: Uint8Array): string | null => {
    if (kind !== 'feature') return 'o MKW100 só usa feature reports';
    if (d.length !== FEATURE_LEN) return `tamanho ${d.length} != ${FEATURE_LEN}`;
    if (d[0] !== 0) return 'report ID diferente de 0';
    if (pagesLeft > 0) {
      pagesLeft--;
      return null;
    }
    if (d[1] !== 0x04) return 'página de dados fora de uma transação';
    const cmd = d[2]!;
    if (!ALLOWED_CMDS.has(cmd)) return `comando 0x${cmd.toString(16)} fora da allowlist`;
    if (cmd === CMD.LIGHTING) pagesLeft = d[9]!;
    if (cmd === CMD.KEYMATRIX) pagesLeft = d[9]!;
    if (cmd === CMD.MACRO) pagesLeft = d[9]! | (d[10]! << 8);
    return null;
  };
}

// ---------------------------------------------------------------- device info

export const deviceInfoRequest = (): Step => ({ data: command(CMD.DEVICE_INFO, 0x02), delayMs: 7, ack: CMD.DEVICE_INFO });
export const parseDeviceInfo = (rsp: Uint8Array) => ({ layout: rsp[21]!, countryCode: rsp[25]! });
export const endStep = (): Step => cmdStep(CMD.END, 7);

// ---------------------------------------------------------------- lighting

export const EFFECTS = ['breathing', 'cycle', 'solid', 'wave', 'stacking', 'custom'] as const;
export type Mkw100Effect = (typeof EFFECTS)[number];

const MODE: Record<Mkw100Effect, number> = { breathing: 0x01, cycle: 0x03, solid: 0x04, wave: 0x05, stacking: 0x08, custom: 0x80 };

export interface LightingSpec {
  effect: Mkw100Effect;
  /** Solid colour (solid effect). */
  color?: RGB;
  /** Up to 5 colours (breathing) / 6 (stacking). */
  colors?: readonly RGB[];
  /** 1..5 */
  level: number;
  /** 1 (slow) .. 5 (fast) */
  speed: number;
  /** wave: 0..3 (180°, 360°, 270°, 90°); stacking: 0 right / 1 left */
  direction?: number;
  /** custom: LED index → colour */
  perKey?: ReadonlyMap<number, RGB>;
}

/** NGENUITY mapping of a 0–100 % brightness to the 1–5 firmware level. */
export const brightnessLevel = (pct: number) => Math.min(5, Math.trunc((pct / 100) * 5 + 1));

function effectPage(mode: number, s: LightingSpec): Uint8Array {
  const b = blank();
  b[1] = mode;
  b[63] = s.level;
  b[64] = s.speed;
  return b;
}

function putColors(b: Uint8Array, colors: readonly RGB[], max: number) {
  colors.slice(0, max).forEach((c, k) => b.set(c, 2 + k * 3));
}

export function lightingPages(s: LightingSpec): Uint8Array[] {
  const palette = s.colors && s.colors.length > 0 ? s.colors : DEFAULT_PALETTE;

  const breathing = effectPage(0x01, s);
  putColors(breathing, palette, 5);
  breathing[61] = 0;

  const cycle = effectPage(0x03, s);
  cycle[62] = 0;

  const solid = effectPage(0x04, s);
  solid.set(s.color ?? [255, 0, 0], 2);

  const wave = effectPage(0x05, s);
  wave[62] = s.effect === 'wave' ? (s.direction ?? 0) : 0;

  const stacking = effectPage(0x08, s);
  putColors(stacking, palette, 6);
  stacking[61] = palette.length >= 5 ? 1 : 0;
  stacking[62] = s.effect === 'stacking' ? (s.direction ?? 0) : 0;

  const custom: Uint8Array[] = [];
  for (let p = 0; p < 9; p++) {
    const b = blank();
    for (let j = 0; j < 16; j++) b[1 + j * 4] = 0x80;
    custom.push(b);
  }
  for (const [led, c] of s.perKey ?? []) {
    const page = custom[Math.floor(led / 16)];
    if (page) page.set(c, 2 + (led % 16) * 4);
  }

  const control = blank();
  control[1] = MODE[s.effect];
  control[2] = 0x05;
  control[63] = 0xaa;
  control[64] = 0x55;

  return [breathing, cycle, solid, wave, stacking, ...custom, control];
}

export function lightingSteps(s: LightingSpec): Step[] {
  const pages = lightingPages(s);
  return [
    { data: command(CMD.LIGHTING, pages.length), delayMs: 30, ack: CMD.LIGHTING },
    ...pages.map((data) => ({ data, delayMs: 6 })),
    cmdStep(CMD.END, 7),
  ];
}

// ---------------------------------------------------------------- key matrix

export const MATRIX_SIZE = 144;
export type MatrixEntry = readonly [number, number, number, number];

export const KEY_TYPE = { DEFAULT: 0, MOUSE: 1, KEY: 2, MEDIA: 3, DISABLED: 5, MACRO: 6 } as const;
export const MODIFIER_BITS: Readonly<Record<number, number>> = {
  0xe0: 0x01, // LCtrl
  0xe1: 0x02, // LShift
  0xe2: 0x04, // LAlt
  0xe3: 0x08, // LWin
  0xe4: 0x10, // RCtrl
  0xe5: 0x20, // RShift
  0xe6: 0x40, // RAlt
  0xe7: 0x80, // RWin
};
export const MACRO_PLAY = { once: 0, repeat: 2, hold: 3 } as const;

/** Unlock handshake that precedes key-matrix and macro writes. */
function unlockSteps(): Step[] {
  // NGENUITY also writes one report filled by Random.NextBytes (including the report-ID byte);
  // with a non-zero report ID that write is rejected by Windows, so in practice it almost never
  // reaches the device. We skip it. ⚠️ Hardware (fw 2102, 2026-12-08): without it the keyboard
  // ACKs 0xAB but refuses the following 0x02 (status 0xff, even after 200 ms) and, when that is
  // ignored, also 0x08/0x0C. Keyboard remap does not work until this handshake is known.
  return [cmdStep(CMD.UNLOCK, 7), cmdStep(CMD.END, 10)];
}

export function keyMatrixSteps(matrix: readonly MatrixEntry[]): Step[] {
  if (matrix.length !== MATRIX_SIZE) throw new RangeError(`matrix must have ${MATRIX_SIZE} entries`);
  const pageCount = 10; // 9 data pages + terminator
  const pages: Step[] = [];
  for (let p = 0; p < pageCount - 1; p++) {
    const b = blank();
    for (let j = 0; j < 16; j++) b.set(matrix[p * 16 + j]!, 1 + j * 4);
    pages.push({ data: b, delayMs: 5 });
  }
  return [
    ...unlockSteps(),
    { data: command(CMD.KEYMATRIX, pageCount), delayMs: pageCount * 2, ack: CMD.KEYMATRIX },
    ...pages,
    { data: terminator(), delayMs: 10 },
    cmdStep(CMD.END, 10),
    cmdStep(CMD.APPLY_KEYMATRIX, 7),
  ];
}

export const defaultMatrix = (): MatrixEntry[] => Array.from({ length: MATRIX_SIZE }, () => [0, 0, 0, 0] as const);

// ---------------------------------------------------------------- macros

export const MAX_MACROS = 100;
export const MACRO_HEADER = 400;
export const MACRO_BLOB_LIMIT = 65536;

export interface Mkw100MacroEvent {
  kind: 'key' | 'mouse' | 'wheel';
  /** HID usage (key), button bit (mouse: 1 L, 2 R, 4 M, 8 back, 16 fwd) or 1/255 (wheel up/down) */
  code: number;
  pressed: boolean;
  /** Delay until the next event (ms); 0 is stored as 100 by the firmware convention. */
  delayMs: number;
}

export function macroBlob(macros: readonly (readonly Mkw100MacroEvent[])[]): Uint8Array {
  if (macros.length > MAX_MACROS) throw new RangeError(`máximo de ${MAX_MACROS} macros`);
  const size = MACRO_HEADER + macros.reduce((n, m) => n + 8 + m.length * 8, 0);
  if (size >= MACRO_BLOB_LIMIT) throw new RangeError(`macros ocupam ${size} bytes (limite ${MACRO_BLOB_LIMIT - 1})`);
  const blob = new Uint8Array(size);
  const dv = new DataView(blob.buffer);
  let off = MACRO_HEADER;
  macros.forEach((events, i) => {
    dv.setInt32(i * 4, off, true);
    dv.setInt32(off, events.length * 2, true);
    off += 8;
    for (const e of events) {
      let flags = 0;
      if (e.kind === 'key') flags = 0x30 | (e.pressed ? 0x80 : 0);
      else if (e.kind === 'mouse') flags = 0x10 | (e.pressed ? 0x80 : 0);
      else flags = 0xa0;
      blob[off + 2] = e.code;
      blob[off + 3] = flags;
      const delay = e.delayMs === 0 ? 100 : e.delayMs;
      blob[off + 4] = delay & 0xff;
      blob[off + 5] = (delay >> 8) & 0xff;
      blob[off + 7] = 0x50;
      off += 8;
    }
  });
  return blob;
}

export function macroSteps(blob: Uint8Array): Step[] {
  const pages = Math.ceil(blob.length / 64);
  const begin = command(CMD.MACRO);
  begin[9] = (pages + 1) & 0xff;
  begin[10] = (pages + 1) >> 8;
  const data: Step[] = [];
  for (let p = 0; p < pages; p++) {
    const b = blank();
    b.set(blob.subarray(p * 64, p * 64 + 64), 1);
    data.push({ data: b, delayMs: 5 });
  }
  return [
    ...unlockSteps(),
    { data: begin, delayMs: (pages + 1) * 2, ack: CMD.MACRO },
    ...data,
    { data: terminator(), delayMs: 10 },
    cmdStep(CMD.END, 10),
    cmdStep(CMD.KEEPALIVE, 10),
    cmdStep(CMD.APPLY_MACRO, 10),
    cmdStep(CMD.KEEPALIVE, 10),
    cmdStep(CMD.APPLY_KEYMATRIX, 7),
  ];
}
