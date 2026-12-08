import { EFFECTS as KB_EFFECTS, brightnessLevel, lightingSteps, type Mkw100Effect } from '../devices/alloy-mkw100/protocol.js';
import { MOUSE_EFFECTS, FRAME_INTERVAL_MS, effectFrames, type MouseEffect } from '../devices/pulsefire-haste2-wireless/effects.js';
import { buildFrameUpload, buildSetBrightness, profileMask } from '../devices/pulsefire-haste2-wireless/protocol.js';
import { validation } from '../errors.js';
import { DEFAULT_PALETTE, type RGB } from '../model.js';
import type { Mkw100LightingState } from '../state.js';
import { ensureMouseOnline, mkw100, requireCapability, universal, withTransport, type ServiceContext } from './context.js';

export interface LightingRequest {
  effect?: string;
  color?: RGB;
  colors?: RGB[];
  /** 0..100 */
  brightness?: number;
  /** 1..5 */
  speed?: number;
  direction?: number;
  /** Mouse: also write to onboard profile. (Keyboard firmware always keeps the last effect.) */
  save?: boolean;
  profile?: number;
}

export function supportedEffects(ctx: ServiceContext): readonly string[] {
  return ctx.device.descriptor.kind === 'keyboard' ? KB_EFFECTS.filter((e) => e !== 'custom') : MOUSE_EFFECTS;
}

function validate(ctx: ServiceContext, r: LightingRequest): void {
  requireCapability(ctx, 'lighting', 'iluminação');
  if (r.effect !== undefined && !supportedEffects(ctx).includes(r.effect)) {
    throw validation(
      `efeito "${r.effect}" não suportado por ${ctx.device.descriptor.name}`,
      `efeitos disponíveis: ${supportedEffects(ctx).join(', ')}`,
    );
  }
  if (r.brightness !== undefined && !(Number.isInteger(r.brightness) && r.brightness >= 0 && r.brightness <= 100)) {
    throw validation(`brilho inválido: ${r.brightness} (use um inteiro de 0 a 100)`);
  }
  if (r.speed !== undefined && !(Number.isInteger(r.speed) && r.speed >= 1 && r.speed <= 5)) {
    throw validation(`velocidade inválida: ${r.speed} (use 1 a 5)`);
  }
  if (r.direction !== undefined && !(Number.isInteger(r.direction) && r.direction >= 0 && r.direction <= 3)) {
    throw validation(`direção inválida: ${r.direction} (use 0 a 3)`);
  }
  if (r.colors && r.colors.length > 6) throw validation('no máximo 6 cores');
  if (r.profile !== undefined && !(Number.isInteger(r.profile) && r.profile >= 1 && r.profile <= 16)) {
    throw validation(`perfil inválido: ${r.profile}`);
  }
}

const KB_DEFAULT: Mkw100LightingState = { effect: 'wave', color: [255, 0, 0], brightness: 100, speed: 3, direction: 0 };

export interface LightingResult {
  device: string;
  effect: string;
  color?: string;
  brightness?: number;
  speed?: number;
  persisted: boolean;
}

export async function applyLighting(ctx: ServiceContext, r: LightingRequest): Promise<LightingResult> {
  validate(ctx, r);
  return ctx.device.descriptor.kind === 'keyboard' ? applyKeyboard(ctx, r) : applyMouse(ctx, r);
}

async function applyKeyboard(ctx: ServiceContext, r: LightingRequest): Promise<LightingResult> {
  const state = ctx.state.load();
  const prev = state.mkw100Lighting ?? KB_DEFAULT;
  const effect = r.effect ?? (r.color ? 'solid' : prev.effect);
  const next: Mkw100LightingState = {
    effect,
    color: (r.color as [number, number, number]) ?? prev.color,
    colors: (r.colors as [number, number, number][]) ?? prev.colors,
    brightness: r.brightness ?? prev.brightness,
    speed: r.speed ?? prev.speed,
    direction: r.direction ?? prev.direction,
  };
  await withTransport(ctx, (t) =>
    mkw100(ctx, t).run(
      lightingSteps({
        effect: next.effect as Mkw100Effect,
        color: next.color,
        colors: next.colors ?? DEFAULT_PALETTE,
        level: brightnessLevel(next.brightness),
        speed: next.speed,
        direction: next.direction,
      }),
    ),
  );
  if (!ctx.dryRun) ctx.state.save({ ...state, mkw100Lighting: next });
  return { device: ctx.device.id, effect: next.effect, brightness: next.brightness, speed: next.speed, persisted: true };
}

async function applyMouse(ctx: ServiceContext, r: LightingRequest): Promise<LightingResult> {
  const save = r.save ?? false;
  const mask = save ? profileMask([r.profile ?? 1]) : 0;
  const color: RGB = r.color ?? r.colors?.[0] ?? [255, 0, 0];
  const effect = (r.effect ?? (r.color ? 'solid' : undefined)) as MouseEffect | undefined;
  await withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    await ensureMouseOnline(ctx, s);
    if (effect) {
      // Live changes (mask 0) also go through the frame upload: a single 0x44/2 direct frame is
      // overwritten by the running onboard animation (hardware, fw 1100, 2026-12-08).
      await s.sendAll(buildFrameUpload(effectFrames(effect, color, r.speed ?? 3), mask, FRAME_INTERVAL_MS));
    }
    if (r.brightness !== undefined) {
      if (save) await s.send(buildSetBrightness(r.brightness, mask));
      await s.send(buildSetBrightness(r.brightness, 0));
    }
  });
  return {
    device: ctx.device.id,
    effect: effect ?? 'unchanged',
    ...(effect ? { color: '#' + color.map((c) => c.toString(16).padStart(2, '0')).join('') } : {}),
    ...(r.brightness !== undefined ? { brightness: r.brightness } : {}),
    persisted: save,
  };
}
