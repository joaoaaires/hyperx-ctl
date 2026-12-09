import { EFFECTS as KB_EFFECTS } from '../devices/alloy-mkw100/protocol.js';
import type { DiscoveredDevice } from '../devices/discovery.js';
import { MOUSE_EFFECTS } from '../devices/pulsefire-haste2-wireless/effects.js';
import {
  BUTTONS,
  DPI_MAX,
  DPI_MIN,
  DPI_STEP,
  MAX_DPI_STAGES,
  MAX_MACRO_ACTIONS,
  RSP,
  buildGetBattery,
  buildGetDeviceInfo,
  buildGetDpi,
  parseBattery,
  parseDeviceInfo,
  parseDpi,
} from '../devices/pulsefire-haste2-wireless/protocol.js';
import { HxError, errorHint } from '../errors.js';
import { colorHex } from '../model.js';
import type { Transport } from '../transport/transport.js';
import { ensureMouseOnline, mkw100, universal, withTransport, type ServiceContext } from './context.js';
import { SUPPORTED_POLLING } from './performance.js';
import type { DeviceSnapshot, DeviceStatus, Feature, FeatureState } from './snapshot-types.js';

export type { DeviceSnapshot } from './snapshot-types.js';

export const DONGLE_ONLY = 'só funciona pelo dongle: pelo cabo o mouse recusa os comandos de botões e macros';
export const MOUSE_UNAVAILABLE = 'mouse indisponível (desligado, dormindo, fora de alcance ou ligado pelo cabo)';
const MOUSE_UNAVAILABLE_HINT = 'mexa o mouse para acordá-lo; se o cabo estiver conectado, o mouse aparece pelo cabo';
const READING = 'lendo o estado do periférico';

/**
 * Which controls a device shows, and which of them are disabled (with the reason) for its current
 * connection and status. Lives here, not in the UI, so the rules are not duplicated.
 */
export function deviceFeatures(device: DiscoveredDevice, status: DeviceStatus): Partial<Record<Feature, FeatureState>> {
  const caps = device.descriptor.capabilities;
  const blocked = status === 'mouse-unavailable' ? MOUSE_UNAVAILABLE : status === 'reading' ? READING : undefined;
  const write = (reason = blocked): FeatureState => (reason ? { enabled: false, reason } : { enabled: true });
  const f: Partial<Record<Feature, FeatureState>> = {};
  if (caps.has('lighting')) f.lighting = write();
  if (device.descriptor.kind === 'keyboard') {
    f['reset-lighting'] = write();
    return f;
  }
  if (caps.has('performance')) f.performance = write();
  if (caps.has('battery')) f.battery = write();
  if (caps.has('remap')) {
    const reason = device.connection === 'wired' ? DONGLE_ONLY : blocked;
    f.buttons = write(reason);
    f['reset-buttons'] = write(reason);
  }
  f['factory-reset'] = write();
  return f;
}

/** Snapshot before any read: what the descriptor alone says. */
export function initialSnapshot(device: DiscoveredDevice): DeviceSnapshot {
  const mouse = device.descriptor.kind === 'mouse';
  return {
    id: device.id,
    model: device.descriptor.name,
    kind: device.descriptor.kind,
    connection: device.connection,
    firmware: device.firmware,
    status: 'reading',
    features: deviceFeatures(device, 'reading'),
    lighting: mouse
      ? { effects: MOUSE_EFFECTS, speed: false, direction: false, save: true }
      : { effects: KB_EFFECTS.filter((e) => e !== 'custom'), speed: true, direction: true, save: false },
    ...(mouse
      ? {
          limits: {
            dpiMin: DPI_MIN,
            dpiMax: DPI_MAX,
            dpiStep: DPI_STEP,
            maxStages: MAX_DPI_STAGES,
            polling: SUPPORTED_POLLING,
            macroActions: MAX_MACRO_ACTIONS,
            buttons: Object.keys(BUTTONS),
          },
        }
      : {}),
    readAt: 0,
  };
}

const finish = (ctx: ServiceContext, s: DeviceSnapshot, status: DeviceStatus, extra: Partial<DeviceSnapshot> = {}): DeviceSnapshot => ({
  ...s,
  ...extra,
  status,
  features: deviceFeatures(ctx.device, status),
  readAt: Date.now(),
});

/**
 * Reads the current state of a device with query commands only: nothing it sends changes the
 * device. A failed read still returns a snapshot, with the status and reason.
 */
export async function getDeviceState(ctx: ServiceContext): Promise<DeviceSnapshot> {
  let base = initialSnapshot(ctx.device);
  if (ctx.device.descriptor.kind === 'keyboard') {
    const last = ctx.state.load().mkw100Lighting;
    if (last) {
      const { effect, color, brightness, speed, direction } = last;
      base = { ...base, lastLighting: { effect, color: colorHex(color), brightness, speed, direction } };
    }
  }
  try {
    return await withTransport(ctx, (t) => (ctx.device.descriptor.kind === 'keyboard' ? readKeyboard(ctx, t, base) : readMouse(ctx, t, base)));
  } catch (e) {
    if (!(e instanceof HxError)) throw e;
    if (e.code === 'UNAVAILABLE') return finish(ctx, base, 'mouse-unavailable', { detail: MOUSE_UNAVAILABLE, hint: MOUSE_UNAVAILABLE_HINT });
    const hint = errorHint(e);
    return finish(ctx, base, e.code === 'IN_USE' ? 'in-use' : 'no-response', { detail: e.message, ...(hint ? { hint } : {}) });
  }
}

async function readKeyboard(ctx: ServiceContext, t: Transport, base: DeviceSnapshot): Promise<DeviceSnapshot> {
  const info = await mkw100(ctx, t).deviceInfo();
  return finish(ctx, base, 'ok', { layout: { layout: info.layout, countryCode: info.countryCode } });
}

async function readMouse(ctx: ServiceContext, t: Transport, base: DeviceSnapshot): Promise<DeviceSnapshot> {
  const s = universal(ctx, t);
  await ensureMouseOnline(ctx, s);
  const info = parseDeviceInfo(await s.query(buildGetDeviceInfo(), RSP.DEVICE, 1));
  const optional = async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof HxError && e.code === 'TIMEOUT') return undefined;
      throw e;
    }
  };
  const battery = await optional(async () => parseBattery(await s.query(buildGetBattery(), RSP.BATTERY, 2)));
  const dpi = await optional(async () => parseDpi(await s.query(buildGetDpi(), RSP.DPI, 2)));
  return finish(ctx, base, 'ok', {
    firmware: info.firmware,
    ...(battery && battery.level <= 100 ? { battery } : {}),
    ...(dpi
      ? {
          performance: {
            pollingHz: dpi.pollingHz,
            activeStage: dpi.active + 1,
            stages: dpi.stages.map((st, i) => ({ stage: i + 1, dpi: st.dpi, color: colorHex(st.color) })),
          },
        }
      : {}),
  });
}
