import { readFileSync } from 'node:fs';
import { brightnessLevel, lightingSteps } from '../devices/alloy-mkw100/protocol.js';
import { MEDIA, keyUsage } from '../devices/hid-usage.js';
import * as U from '../devices/pulsefire-haste2-wireless/protocol.js';
import { HxError, unsupported, validation } from '../errors.js';
import { DEFAULT_PALETTE } from '../model.js';
import { RemapFileSchema, type Action, type Macro, type RemapFile } from '../config/remap-schema.js';
import { ensureMouseOnline, mkw100, requireCapability, universal, withTransport, type ServiceContext } from './context.js';

export interface RemapOptions {
  /** Explicit confirmation required to change the left button. */
  allowLeftClick?: boolean;
}

export function loadRemapFile(path: string): RemapFile {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw validation(`não foi possível ler ${path}: ${(e as Error).message}`);
  }
  return parseRemap(raw);
}

export function parseRemap(raw: unknown): RemapFile {
  const r = RemapFileSchema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0]!;
    throw validation(`arquivo de remapeamento inválido em "${issue.path.join('.') || '(raiz)'}": ${issue.message}`);
  }
  return r.data;
}

const MOUSE_BITS = { left: 0x01, right: 0x02, middle: 0x04, back: 0x08, forward: 0x10 } as const;

const at = (where: string, msg: string) => validation(`${where}: ${msg}`);

function usageOf(where: string, name: string): number {
  const u = keyUsage(name);
  if (u === undefined) throw at(where, `tecla desconhecida "${name}"`);
  return u;
}

// ---------------------------------------------------------------- macro events (shared)

interface Ev {
  kind: 'key' | 'mouse' | 'wheel';
  code: number;
  pressed: boolean;
  delayMs: number;
}

function macroEvents(where: string, m: Macro): Ev[] {
  const out: Ev[] = [];
  const target = (t: string): Pick<Ev, 'kind' | 'code'> => {
    const [prefix, rest] = t.includes(':') ? (t.split(':', 2) as [string, string]) : ['', t];
    if (prefix === 'mouse') {
      const bit = MOUSE_BITS[rest as keyof typeof MOUSE_BITS];
      if (!bit) throw at(where, `botão de mouse desconhecido "${rest}"`);
      return { kind: 'mouse', code: bit };
    }
    if (prefix === 'wheel') {
      if (rest !== 'up' && rest !== 'down') throw at(where, `roda: use wheel:up ou wheel:down`);
      return { kind: 'wheel', code: rest === 'up' ? 0x01 : 0xff };
    }
    return { kind: 'key', code: usageOf(where, rest) };
  };
  for (const step of m.steps) {
    if ('delay' in step) {
      const last = out.at(-1);
      if (!last) throw at(where, 'a macro não pode começar com delay');
      last.delayMs = step.delay;
      continue;
    }
    const d = m.defaultDelayMs;
    if ('tap' in step) {
      const t = target(step.tap);
      out.push({ ...t, pressed: true, delayMs: d }, { ...t, pressed: false, delayMs: d });
    } else if ('down' in step) {
      out.push({ ...target(step.down), pressed: true, delayMs: d });
    } else {
      out.push({ ...target(step.up), pressed: false, delayMs: d });
    }
  }
  return out;
}

// ---------------------------------------------------------------- mouse (Universal)

interface MousePlan {
  entries: U.KeyEntry[];
  groups: U.MacroGroup[];
}

const UNIVERSAL_PLAY = { once: U.PLAY.ONCE, times: U.PLAY.TIMES, toggle: U.PLAY.TOGGLE, hold: U.PLAY.WHILE_HELD } as const;
const DPI_FN = {
  'cycle-up': U.EXTRA.DPI_CYCLE_UP,
  'cycle-down': U.EXTRA.DPI_CYCLE_DOWN,
  up: U.EXTRA.DPI_UP,
  down: U.EXTRA.DPI_DOWN,
  clutch: U.EXTRA.DPI_CLUTCH,
} as const;

export function compileMouse(file: RemapFile, opts: RemapOptions = {}): MousePlan {
  const entries: U.KeyEntry[] = [];
  const groups: U.MacroGroup[] = [];
  for (const [button, action] of Object.entries(file.bindings)) {
    const where = `bindings.${button}`;
    const src = U.BUTTONS[button as U.ButtonName];
    if (src === undefined) throw at(where, `botão desconhecido (use ${Object.keys(U.BUTTONS).join(', ')})`);
    const leftStays = action.type === 'default' || (action.type === 'mouse' && action.button === 'left' && !action.double);
    if (button === 'left' && !leftStays && !opts.allowLeftClick) {
      throw at(where, 'alterar o clique esquerdo pode deixar o mouse inutilizável; confirme com --allow-left-click');
    }
    const entry = mouseEntry(where, src, action, file, groups);
    if (entry) entries.push(entry);
  }
  return { entries, groups };
}

function mouseEntry(where: string, src: number, a: Action, file: RemapFile, groups: U.MacroGroup[]): U.KeyEntry | null {
  switch (a.type) {
    case 'default':
      return null;
    case 'disabled':
      return [U.FN.EXTRA, src, U.EXTRA.DISABLE, 0];
    case 'key': {
      if (a.modifiers?.length) throw at(where, 'o mouse não aceita tecla + modificadores numa só atribuição; use uma macro');
      return [U.FN.KEYBOARD, src, usageOf(where, a.key), 0];
    }
    case 'mouse':
      return [U.FN.MOUSE, src, MOUSE_BITS[a.button], a.double ? U.MOUSE_SECTION.DOUBLE : U.MOUSE_SECTION.CLICK];
    case 'scroll':
      return [U.FN.MOUSE, src, a.direction === 'up' ? 0x01 : 0xff, U.MOUSE_SECTION.WHEEL];
    case 'media': {
      const u = MEDIA[a.media]!;
      return [U.FN.CONSUMER, src, u & 0xff, u >> 8];
    }
    case 'dpi':
      return [U.FN.EXTRA, src, DPI_FN[a.fn], 0];
    case 'macro': {
      const m = file.macros[a.macro];
      if (!m) throw at(where, `macro "${a.macro}" não definida em "macros"`);
      const evs = macroEvents(`macros.${a.macro}`, m);
      if (evs.length > U.MAX_MACRO_ACTIONS) {
        throw at(`macros.${a.macro}`, `macro com ${evs.length} ações excede o limite do mouse (${U.MAX_MACRO_ACTIONS})`);
      }
      const trig = { key: U.TRIGGER.KEYBOARD, mouse: U.TRIGGER.MOUSE, wheel: U.TRIGGER.WHEEL } as const;
      groups.push({
        source: src,
        play: UNIVERSAL_PLAY[m.play],
        repeat: m.repeat,
        actions: evs.map((e) => ({ code: e.code, trigger: trig[e.kind], pressed: e.pressed, delayMs: e.delayMs })),
      });
      return null; // macros are bound inside the macro group itself
    }
  }
}

// ---------------------------------------------------------------- apply / reset

export interface RemapResult {
  device: string;
  bindings: number;
  macros: number;
  persisted: boolean;
}

/**
 * Hardware (fw 1100, 2026-12-08): over the USB cable the mouse answers 0x20 (buttons) and 0x22 (macros)
 * with a failure ACK; the same commands work through the dongle. Refuse before any byte is sent.
 */
function requireDongleForButtons(ctx: ServiceContext, what: string): void {
  if (ctx.device.descriptor.kind === 'mouse' && ctx.device.connection === 'wired') {
    throw unsupported(
      `${what}: não suportado pelo cabo (${ctx.device.descriptor.name}); o firmware recusa os comandos de botões e macros nesse modo`,
      'desconecte o cabo e use o mouse pelo dongle (-d haste2:dongle)',
    );
  }
}

export async function applyRemap(ctx: ServiceContext, file: RemapFile, opts: RemapOptions = {}): Promise<RemapResult> {
  requireCapability(ctx, 'remap', 'remapeamento');
  requireDongleForButtons(ctx, 'remapeamento');
  const count = Object.keys(file.bindings).length;
  const plan = compileMouse(file, opts);
  await withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    await ensureMouseOnline(ctx, s);
    const masks = file.save ? [U.profileMask([file.profile]), 0] : [0];
    for (const mask of masks) {
      await s.sendAll(U.buildKeyAssign(plan.entries, mask));
      await s.sendAll(U.buildMacroAssign(plan.groups, mask));
    }
  });
  return { device: ctx.device.id, bindings: count, macros: plan.groups.length, persisted: file.save };
}

/** Haste 2 factory button behaviour, written explicitly by `reset` (see resetDefaults). */
const MOUSE_FACTORY_BINDINGS: RemapFile = {
  save: false,
  profile: 1,
  macros: {},
  bindings: {
    left: { type: 'mouse', button: 'left' },
    right: { type: 'mouse', button: 'right' },
    middle: { type: 'mouse', button: 'middle' },
    back: { type: 'mouse', button: 'back' },
    forward: { type: 'mouse', button: 'forward' },
    dpi: { type: 'dpi', fn: 'cycle-up' },
  },
};

export interface ResetOptions {
  /** Mouse only: full factory reset (also DPI, lighting…). */
  factory?: boolean;
  /** Onboard profile that is also cleared (default 1). */
  profile?: number;
}

export async function resetDefaults(ctx: ServiceContext, opts: ResetOptions = {}): Promise<{ device: string; reset: string }> {
  if (ctx.device.descriptor.kind === 'keyboard') {
    if (opts.factory) throw new HxError('UNSUPPORTED', 'o MKW100 não tem comando de reset de fábrica; use reset sem --factory');
    await withTransport(ctx, async (t) => {
      const s = mkw100(ctx, t);
      // The keyboard has no remapping (see its descriptor): reset restores only the factory lighting.
      await s.run(lightingSteps({ effect: 'wave', level: brightnessLevel(100), speed: 3, direction: 0, colors: DEFAULT_PALETTE }));
    });
    if (!ctx.dryRun) {
      const st = ctx.state.load();
      delete st.mkw100Lighting;
      ctx.state.save(st);
    }
    return { device: ctx.device.id, reset: 'lighting' };
  }
  if (!opts.factory) requireDongleForButtons(ctx, 'restauração de botões');
  await withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    await ensureMouseOnline(ctx, s);
    if (opts.factory) {
      await s.send(U.buildFactoryReset());
      return;
    }
    // Hardware (fw 1100, 2026-12-08): the reset commands clear the onboard profile, but the buttons
    // in use only change after a power cycle, and a live-only (mask 0) reset leaves a saved remap in
    // place. So clear the profile and then write the factory bindings explicitly, to the profile and live.
    const mask = U.profileMask([opts.profile ?? 1]);
    await s.send(U.buildKeyAssignReset(mask, true));
    await s.send(U.buildMacroReset(mask, true));
    await s.send(U.buildKeyAssignReset(0, false));
    await s.send(U.buildMacroReset(0, false));
    const factory = compileMouse(MOUSE_FACTORY_BINDINGS, { allowLeftClick: true });
    for (const m of [mask, 0]) await s.sendAll(U.buildKeyAssign(factory.entries, m));
  });
  return { device: ctx.device.id, reset: opts.factory ? 'factory' : 'buttons+macros' };
}

export { macroEvents };
