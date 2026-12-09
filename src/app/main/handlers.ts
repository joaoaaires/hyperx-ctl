import { z } from 'zod';
import type { DiscoveredDevice } from '../../devices/discovery.js';
import { HxError, errorPayload, unsupported, validation } from '../../errors.js';
import { parseColor } from '../../model.js';
import type { ServiceContext } from '../../services/context.js';
import { applyLighting } from '../../services/lighting.js';
import { setPerformance } from '../../services/performance.js';
import { applyRemap, compileMouse, parseRemap, resetDefaults } from '../../services/remapping.js';
import type { DeviceSnapshot } from '../../services/snapshot-types.js';
import type { AppState, HyperxApi, Result, Settings, WriteOutcome } from '../shared/ipc.js';
import type { DeviceQueue } from './queue.js';

export interface Services {
  applyLighting: typeof applyLighting;
  setPerformance: typeof setPerformance;
  applyRemap: typeof applyRemap;
  resetDefaults: typeof resetDefaults;
}

export const realServices: Services = { applyLighting, setPerformance, applyRemap, resetDefaults };

export interface SettingsStore {
  get(): Settings;
  set(s: Settings): Settings;
}

export interface HandlerDeps {
  monitor: {
    snapshots(): DeviceSnapshot[];
    device(id: string): DiscoveredDevice | undefined;
    refresh(id: string): Promise<DeviceSnapshot>;
  };
  queue: DeviceQueue;
  /** A ServiceContext that opens the device only during the operation. */
  context: (device: DiscoveredDevice) => ServiceContext;
  services?: Services;
  settings: SettingsStore;
  ngenuityRunning: () => boolean;
  platform?: string;
}

export type Handlers = Omit<HyperxApi, 'onEvent'>;

// ------------------------------------------------------------------ input schemas

const Id = z.string().min(1);
const int = (min: number, max: number) => z.number().int().min(min).max(max);

const LightingSchema = z
  .object({
    effect: z.string().min(1).optional(),
    color: z.string().regex(/^#[0-9a-f]{6}$/i, 'use #RRGGBB').optional(),
    brightness: int(0, 100).optional(),
    speed: int(1, 5).optional(),
    direction: int(0, 3).optional(),
    save: z.boolean().optional(),
  })
  .strict();

const PerformanceSchema = z
  .object({
    stages: z.array(z.number().int()).min(1).max(5),
    activeStage: z.number().int(),
    pollingHz: z.number().int(),
    save: z.boolean(),
  })
  .strict();

const RemapSchema = z.object({ file: z.unknown(), allowLeftClick: z.boolean() }).strict();

const ResetSchema = z
  .object({ kind: z.enum(['buttons', 'factory', 'lighting']), confirmed: z.literal(true, 'confirmação obrigatória') })
  .strict();

const SettingsSchema = z.object({ openAtLogin: z.boolean() }).strict();

function parse<T>(schema: z.ZodType<T>, raw: unknown, what: string): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0]!;
    throw validation(`${what} inválido em "${issue.path.join('.') || '(raiz)'}": ${issue.message}`);
  }
  return r.data;
}

async function wrap<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, error: errorPayload(e) };
  }
}

// ------------------------------------------------------------------ handlers

/**
 * IPC handlers as plain functions (testable without Electron). Every input is validated before a
 * device is opened; every device access goes through the per-device queue.
 */
export function createHandlers(deps: HandlerDeps): Handlers {
  const services = deps.services ?? realServices;

  const deviceOf = (rawId: unknown) => {
    const id = parse(Id, rawId, 'id');
    const device = deps.monitor.device(id);
    if (!device) throw new HxError('NOT_FOUND', `${id} não está conectado`);
    return device;
  };

  /** Runs a write through the queue, then re-reads the device so the UI shows what it has now. */
  async function write(device: DiscoveredDevice, fn: (ctx: ServiceContext) => Promise<string>): Promise<WriteOutcome> {
    const message = await deps.queue.run(device.id, () => fn(deps.context(device)));
    const snapshot = await deps.monitor.refresh(device.id).catch(() => undefined);
    return snapshot ? { message, snapshot } : { message };
  }

  return {
    listDevices: () =>
      wrap<AppState>(() => ({
        devices: deps.monitor.snapshots(),
        ngenuityRunning: deps.ngenuityRunning(),
        platform: deps.platform ?? process.platform,
      })),

    refresh: (id) => wrap(() => deps.monitor.refresh(deviceOf(id).id)),

    applyLighting: (id, raw) =>
      wrap(() => {
        const device = deviceOf(id);
        const input = parse(LightingSchema, raw, 'iluminação');
        const { color, ...rest } = input;
        const req = { ...rest, ...(color ? { color: parseColor(color) } : {}) };
        return write(device, async (ctx) => {
          const r = await services.applyLighting(ctx, req);
          if (device.descriptor.kind === 'keyboard') return `Iluminação aplicada (${r.effect})`;
          return r.persisted ? 'Iluminação aplicada e gravada no mouse' : 'Iluminação aplicada (não gravada no mouse)';
        });
      }),

    setPerformance: (id, raw) =>
      wrap(() => {
        const device = deviceOf(id);
        const input = parse(PerformanceSchema, raw, 'desempenho');
        return write(device, async (ctx) => {
          await services.setPerformance(ctx, input);
          return input.save ? 'Desempenho aplicado e gravado no mouse' : 'Desempenho aplicado (não gravado no mouse)';
        });
      }),

    applyRemap: (id, raw) =>
      wrap(() => {
        const device = deviceOf(id);
        const input = parse(RemapSchema, raw, 'remapeamento');
        const file = parseRemap(input.file);
        const opts = { allowLeftClick: input.allowLeftClick };
        if (device.descriptor.kind === 'mouse') compileMouse(file, opts); // whole file checked before the queue
        return write(device, async (ctx) => {
          const r = await services.applyRemap(ctx, file, opts);
          return `${r.bindings} botão(ões) e ${r.macros} macro(s) aplicados${r.persisted ? ' e gravados no mouse' : ''}`;
        });
      }),

    reset: (id, raw) =>
      wrap(() => {
        const device = deviceOf(id);
        const { kind } = parse(ResetSchema, raw, 'restauração');
        const keyboard = device.descriptor.kind === 'keyboard';
        if ((kind === 'lighting') !== keyboard) throw unsupported(`restauração "${kind}" não se aplica a ${device.descriptor.name}`);
        return write(device, async (ctx) => {
          await services.resetDefaults(ctx, kind === 'factory' ? { factory: true } : {});
          return { buttons: 'Botões e macros restaurados', factory: 'Mouse restaurado aos padrões de fábrica', lighting: 'Iluminação de fábrica restaurada' }[kind];
        });
      }),

    getSettings: () => wrap(() => deps.settings.get()),

    setSettings: (raw) => wrap(() => deps.settings.set(parse(SettingsSchema, raw, 'configurações'))),
  };
}
