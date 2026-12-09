import { describe, expect, it } from 'vitest';
import { CMD } from '../src/devices/alloy-mkw100/protocol.js';
import { ackFor, universalResponder } from '../src/devices/pulsefire-haste2-wireless/session.js';
import * as U from '../src/devices/pulsefire-haste2-wireless/protocol.js';
import { HxError } from '../src/errors.js';
import { DONGLE_ONLY, MOUSE_UNAVAILABLE, getDeviceState } from '../src/services/snapshot.js';
import type { Responder } from '../src/transport/test-transports.js';
import { ctxFor, keyboard, mouse } from './helpers.js';

/** Mouse queries only: connection, device info, battery, DPI. */
const MOUSE_READS = new Set(['52:1', '10:1', '50:2', '32:2']);
/** Keyboard: device info request and the END that closes it. */
const KB_READS = new Set<number>([CMD.DEVICE_INFO, CMD.END]);

const mouseWrites = (t: { writes: { data: Uint8Array }[] }) => t.writes.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`);

function fullMouse(): Responder {
  const dpi = U.buildDpiReport({ pollingHz: 1000, active: 1, stages: [{ dpi: 800, color: [255, 0, 0] }, { dpi: 1600, color: [0, 0, 255] }] });
  return universalResponder({
    '10:1': (r) => {
      const b = U.req(U.RSP.DEVICE, 1);
      b[43] = 0x00;
      b[44] = 0x11;
      return [ackFor(r), b];
    },
    '50:2': (r) => {
      const b = U.req(U.RSP.BATTERY, 2);
      b[2] = 55;
      b[3] = 0;
      return [ackFor(r), b];
    },
    '32:2': (r) => [ackFor(r), dpi],
  });
}

describe('getDeviceState', () => {
  it('mouse via dongle: firmware, battery, DPI stages and polling, read-only', async () => {
    const { ctx, t } = ctxFor(mouse('dongle'), fullMouse());
    const s = await getDeviceState(ctx);
    expect(s).toMatchObject({
      id: 'haste2:dongle',
      kind: 'mouse',
      connection: 'dongle',
      status: 'ok',
      firmware: '1100',
      battery: { level: 55, state: 'discharging' },
      performance: { pollingHz: 1000, activeStage: 2, stages: [{ stage: 1, dpi: 800, color: '#ff0000' }, { stage: 2, dpi: 1600, color: '#0000ff' }] },
    });
    expect(s.features).toEqual({
      lighting: { enabled: true },
      performance: { enabled: true },
      battery: { enabled: true },
      buttons: { enabled: true },
      'reset-buttons': { enabled: true },
      'factory-reset': { enabled: true },
    });
    expect(s.lighting.effects).toEqual(['solid', 'breathing', 'cycle']);
    expect(s.readAt).toBeGreaterThan(0);
    expect(mouseWrites(t).every((k) => MOUSE_READS.has(k))).toBe(true);
    expect(t.closed).toBe(true);
  });

  it('mouse via cable: buttons and button reset disabled with the reason', async () => {
    const { ctx, t } = ctxFor(mouse('wired'), fullMouse());
    const s = await getDeviceState(ctx);
    expect(s.status).toBe('ok');
    expect(s.features.buttons).toEqual({ enabled: false, reason: DONGLE_ONLY });
    expect(s.features['reset-buttons']).toEqual({ enabled: false, reason: DONGLE_ONLY });
    expect(s.features.lighting).toEqual({ enabled: true });
    expect(mouseWrites(t)).not.toContain('52:1'); // no dongle check over the cable
    expect(mouseWrites(t).every((k) => MOUSE_READS.has(k))).toBe(true);
  });

  it('mouse unavailable: every write disabled, only the connection is queried', async () => {
    const asleep = universalResponder({ '52:1': (r) => [ackFor(r), U.req(U.RSP.CONNECTION, 1)] });
    const { ctx, t } = ctxFor(mouse('dongle'), asleep);
    const s = await getDeviceState(ctx);
    expect(s.status).toBe('mouse-unavailable');
    expect(s.detail).toBe(MOUSE_UNAVAILABLE);
    for (const f of ['lighting', 'performance', 'buttons', 'reset-buttons'] as const) {
      expect(s.features[f]).toEqual({ enabled: false, reason: MOUSE_UNAVAILABLE });
    }
    expect(s.battery).toBeUndefined();
    expect(mouseWrites(t)).toEqual(['52:1']);
  });

  it('keyboard: layout from the keyboard, lighting from the saved state, no mouse controls', async () => {
    const { ctx, t, state } = ctxFor(keyboard());
    state.state.mkw100Lighting = { effect: 'solid', color: [255, 0, 0], brightness: 80, speed: 3, direction: 0 };
    const s = await getDeviceState(ctx);
    expect(s).toMatchObject({ kind: 'keyboard', status: 'ok', layout: { layout: 0, countryCode: 0 } });
    expect(s.lastLighting).toEqual({ effect: 'solid', color: '#ff0000', brightness: 80, speed: 3, direction: 0 });
    expect(Object.keys(s.features).sort()).toEqual(['lighting', 'reset-lighting']);
    expect(s.lighting).toMatchObject({ speed: true, direction: true, save: false });
    expect(s.lighting.effects).toEqual(['breathing', 'cycle', 'solid', 'wave', 'stacking']);
    expect(s.limits).toBeUndefined();
    expect(t.writes.every((w) => KB_READS.has(w.data[2]!))).toBe(true);
  });

  it('timeout: still a snapshot, marked no-response with the NGENUITY hint', async () => {
    const silent: Responder = { onWrite: () => [], onGetFeature: () => new Uint8Array() };
    const { ctx, t } = ctxFor(mouse('wired'), silent, 20);
    const s = await getDeviceState(ctx);
    expect(s.status).toBe('no-response');
    expect(s.hint).toContain('NGENUITY');
    expect(mouseWrites(t).every((k) => MOUSE_READS.has(k))).toBe(true);
  });

  it('device in use: status in-use with the hint', async () => {
    const { ctx } = ctxFor(keyboard());
    ctx.open = async () => {
      throw new HxError('IN_USE', 'acesso negado', 'feche o NGENUITY');
    };
    expect(await getDeviceState(ctx)).toMatchObject({ status: 'in-use', hint: 'feche o NGENUITY' });
  });
});
