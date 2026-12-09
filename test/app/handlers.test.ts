import { describe, expect, it, vi } from 'vitest';
import { createHandlers, realServices, type Services } from '../../src/app/main/handlers.js';
import { DeviceQueue } from '../../src/app/main/queue.js';
import type { DiscoveredDevice } from '../../src/devices/discovery.js';
import { HxError } from '../../src/errors.js';
import { initialSnapshot } from '../../src/services/snapshot.js';
import type { ServiceContext } from '../../src/services/context.js';
import { ctxFor, keyboard, mouse } from '../helpers.js';

function harness(devices: DiscoveredDevice[], services: Partial<Services> = {}) {
  const spies = {
    applyLighting: vi.fn(async () => ({ device: 'x', effect: 'solid', persisted: true })),
    setPerformance: vi.fn(async () => ({ device: 'x', pollingHz: 1000, activeStage: 1, stages: [] })),
    applyRemap: vi.fn(async () => ({ device: 'x', bindings: 1, macros: 0, persisted: false })),
    resetDefaults: vi.fn(async () => ({ device: 'x', reset: 'x' })),
    ...services,
  };
  const opened: string[] = [];
  const refresh = vi.fn(async (id: string) => ({ ...initialSnapshot(devices.find((d) => d.id === id)!), status: 'ok' as const }));
  let settings = { openAtLogin: false };
  const h = createHandlers({
    monitor: {
      snapshots: () => devices.map(initialSnapshot),
      device: (id) => devices.find((d) => d.id === id),
      refresh,
    },
    queue: new DeviceQueue(),
    context: (device): ServiceContext => ({
      device,
      open: async () => {
        opened.push(device.id);
        throw new Error('not in this test');
      },
      timeoutMs: 50,
      dryRun: false,
      state: { load: () => ({}), save: () => undefined },
    }),
    services: spies as unknown as Services,
    settings: { get: () => settings, set: (s) => (settings = s) },
    ngenuityRunning: () => true,
    platform: 'win32',
  });
  return { h, spies, refresh, opened };
}

describe('IPC handlers', () => {
  it('listDevices returns snapshots and the NGENUITY flag', async () => {
    const { h } = harness([keyboard(), mouse()]);
    const r = await h.listDevices();
    expect(r).toMatchObject({ ok: true, value: { ngenuityRunning: true, platform: 'win32' } });
    expect(r.ok && r.value.devices.map((d) => d.id)).toEqual(['mkw100:wired', 'haste2:dongle']);
  });

  it('invalid input never reaches a service', async () => {
    const { h, spies } = harness([keyboard(), mouse()]);
    const bad = [
      await h.applyLighting('mkw100:wired', { color: 'red' }),
      await h.applyLighting('mkw100:wired', { brightness: 150 }),
      await h.applyLighting('mkw100:wired', { color: '#ff0000', extra: 1 } as never),
      await h.setPerformance('haste2:dongle', { stages: [], activeStage: 1, pollingHz: 1000, save: false }),
      await h.applyRemap('haste2:dongle', { file: { bindings: { back: { type: 'teleport' } } } as never, allowLeftClick: false }),
      await h.applyRemap('haste2:dongle', { file: { bindings: { left: { type: 'disabled' } } }, allowLeftClick: false }),
      await h.reset('haste2:dongle', { kind: 'factory', confirmed: false } as never),
      await h.setSettings({ openAtLogin: 'yes' } as never),
    ];
    for (const r of bad) expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    for (const s of Object.values(spies)) expect(s).not.toHaveBeenCalled();
  });

  it('unknown device → NOT_FOUND', async () => {
    const { h } = harness([]);
    expect(await h.applyLighting('mkw100:wired', { color: '#ff0000' })).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('a reset that does not fit the device is refused before the service', async () => {
    const { h, spies } = harness([keyboard(), mouse()]);
    expect(await h.reset('mkw100:wired', { kind: 'factory', confirmed: true })).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED' } });
    expect(await h.reset('haste2:dongle', { kind: 'lighting', confirmed: true })).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED' } });
    expect(spies.resetDefaults).not.toHaveBeenCalled();
  });

  it('valid writes call the service, re-read the device and report a message', async () => {
    const { h, spies, refresh } = harness([keyboard(), mouse()]);
    const r = await h.applyLighting('mkw100:wired', { color: '#ff0000', brightness: 80 });
    expect(r).toMatchObject({ ok: true, value: { message: 'Iluminação aplicada (solid)', snapshot: { id: 'mkw100:wired' } } });
    expect(spies.applyLighting).toHaveBeenCalledWith(expect.anything(), { color: [255, 0, 0], brightness: 80 });
    expect(refresh).toHaveBeenCalledWith('mkw100:wired');
    const m = await h.applyLighting('haste2:dongle', { color: '#00ff00', save: true });
    expect(m).toMatchObject({ ok: true, value: { message: 'Iluminação aplicada e gravada no mouse' } });
    const p = await h.setPerformance('haste2:dongle', { stages: [800, 1600, 3200], activeStage: 2, pollingHz: 1000, save: true });
    expect(p).toMatchObject({ ok: true, value: { message: expect.stringContaining('gravado') } });
    expect(spies.setPerformance).toHaveBeenCalledWith(expect.anything(), { stages: [800, 1600, 3200], activeStage: 2, pollingHz: 1000, save: true });
    expect(await h.reset('haste2:dongle', { kind: 'factory', confirmed: true })).toMatchObject({ ok: true });
    expect(spies.resetDefaults).toHaveBeenCalledWith(expect.anything(), { factory: true });
  });

  it('service errors become {code, message, hint}; timeouts get the NGENUITY hint', async () => {
    const { h } = harness([mouse('wired')], {
      applyLighting: async () => {
        throw new HxError('TIMEOUT', 'sem resposta');
      },
    });
    expect(await h.applyLighting('haste2:wired', { color: '#ff0000' })).toEqual({
      ok: false,
      error: { code: 'TIMEOUT', message: 'sem resposta', hint: expect.stringContaining('NGenuity2Helper') },
    });
  });

  it('with the real services, range errors are caught before the device is opened', async () => {
    const { h, opened } = harness([mouse('dongle'), mouse('wired')].slice(0, 1), realServices);
    expect(await h.setPerformance('haste2:dongle', { stages: [30000], activeStage: 1, pollingHz: 1000, save: false })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', hint: expect.stringContaining('26000') },
    });
    expect(await h.applyLighting('haste2:dongle', { effect: 'wave' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(opened).toEqual([]);
  });

  it('remap over the cable: refused by the service before opening', async () => {
    const { h, opened } = harness([mouse('wired')], realServices);
    const r = await h.applyRemap('haste2:wired', { file: { bindings: { back: { type: 'key', key: 'F13' } } }, allowLeftClick: false });
    expect(r).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED', message: expect.stringContaining('cabo') } });
    expect(opened).toEqual([]);
  });

  it('settings round-trip', async () => {
    const { h } = harness([]);
    expect(await h.setSettings({ openAtLogin: true })).toEqual({ ok: true, value: { openAtLogin: true } });
    expect(await h.getSettings()).toEqual({ ok: true, value: { openAtLogin: true } });
  });

  it('writes to one device are serialised', async () => {
    let active = 0;
    let max = 0;
    const slow = async () => {
      active++;
      max = Math.max(max, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      return { device: 'x', effect: 'solid', persisted: false };
    };
    const { h } = harness([keyboard()], { applyLighting: slow as never });
    await Promise.all([h.applyLighting('mkw100:wired', { color: '#ff0000' }), h.applyLighting('mkw100:wired', { color: '#00ff00' })]);
    expect(max).toBe(1);
  });

  it('end to end with the mock transport: keyboard colour updates the saved state', async () => {
    const kb = keyboard();
    const { ctx, state } = ctxFor(kb);
    const h = createHandlers({
      monitor: { snapshots: () => [], device: () => kb, refresh: async () => initialSnapshot(kb) },
      queue: new DeviceQueue(),
      context: () => ctx,
      settings: { get: () => ({ openAtLogin: false }), set: (s) => s },
      ngenuityRunning: () => false,
    });
    expect(await h.applyLighting('mkw100:wired', { color: '#ff0000' })).toMatchObject({ ok: true });
    expect(state.state.mkw100Lighting).toMatchObject({ effect: 'solid', color: [255, 0, 0] });
  });
});
