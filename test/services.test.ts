import { describe, expect, it } from 'vitest';
import { applyLighting } from '../src/services/lighting.js';
import { getPerformance, setPerformance } from '../src/services/performance.js';
import { getBattery } from '../src/services/battery.js';
import { applyRemap, compileMouse, parseRemap, resetDefaults } from '../src/services/remapping.js';
import { probe } from '../src/services/status.js';
import { universalResponder, ackFor } from '../src/devices/pulsefire-haste2-wireless/session.js';
import { mkw100Responder } from '../src/devices/alloy-mkw100/session.js';
import * as U from '../src/devices/pulsefire-haste2-wireless/protocol.js';
import { CMD, FEATURE_LEN } from '../src/devices/alloy-mkw100/protocol.js';
import type { Responder } from '../src/transport/test-transports.js';
import { ctxFor, keyboard, mouse } from './helpers.js';

const asleep = () => universalResponder({ '52:1': (r) => [ackFor(r), Object.assign(U.req(U.RSP.CONNECTION, 1), {})] });
const battery = (level: number, state: number) =>
  universalResponder({ '50:2': (r) => { const b = U.req(U.RSP.BATTERY, 2); b[2] = level; b[3] = state; return [ackFor(r), b]; } });

describe('lighting service', () => {
  it('keyboard solid colour runs the 0x0A transaction and remembers state', async () => {
    const { ctx, t, state } = ctxFor(keyboard());
    const r = await applyLighting(ctx, { color: [255, 0, 0] });
    expect(r).toMatchObject({ effect: 'solid', persisted: true });
    expect(t.writes).toHaveLength(17);
    expect([t.writes[0]!.data[2], t.writes.at(-1)!.data[2]]).toEqual([CMD.LIGHTING, CMD.END]);
    expect(state.state.mkw100Lighting?.effect).toBe('solid');
  });
  it('keyboard brightness alone re-sends the remembered effect', async () => {
    const { ctx, t, state } = ctxFor(keyboard());
    state.state.mkw100Lighting = { effect: 'cycle', color: [0, 0, 255], brightness: 100, speed: 2, direction: 0 };
    await applyLighting(ctx, { brightness: 50 });
    const control = t.writes.find((w) => w.data[63] === 0xaa)!;
    expect(control.data[1]).toBe(0x03);
    expect(t.writes[2]!.data[63]).toBe(3); // cycle page brightness level for 50 %
  });
  it('rejects invalid brightness / unsupported effect without opening the device', async () => {
    const { ctx, opened } = ctxFor(keyboard());
    await expect(applyLighting(ctx, { brightness: 150 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(applyLighting(ctx, { effect: 'rainbow-explosion' })).rejects.toMatchObject({ code: 'VALIDATION', hint: expect.stringContaining('wave') });
    expect(opened()).toBe(0);
  });
  it('mouse lists only its own effects', async () => {
    const { ctx } = ctxFor(mouse());
    await expect(applyLighting(ctx, { effect: 'wave' })).rejects.toMatchObject({ hint: expect.stringContaining('breathing') });
  });
  it('mouse colour uploads frames: live with mask 0, --save to profile 1', async () => {
    const live = ctxFor(mouse());
    await applyLighting(live.ctx, { color: [0, 255, 0] });
    expect(live.t.writes.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`)).toEqual(['52:1', '44:3', '44:4', '42:2']);
    expect(live.t.writes[3]!.data[2]).toBe(0); // mask 0 = live; a lone 0x44/2 frame is overwritten on hardware
    const saved = ctxFor(mouse());
    await applyLighting(saved.ctx, { color: [0, 255, 0], save: true });
    const ops = saved.t.writes.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`);
    expect(ops).toEqual(['52:1', '44:3', '44:4', '42:2']);
    expect(saved.t.writes[3]!.data[2]).toBe(1); // mask profile 1
  });
  it('refuses to configure a sleeping mouse', async () => {
    const { ctx, t } = ctxFor(mouse(), asleep());
    await expect(applyLighting(ctx, { color: [1, 1, 1] })).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(t.writes.map((w) => w.data[0])).toEqual([0x52]);
  });
});

describe('performance service', () => {
  it('sets a complete config even when the device cannot be read', async () => {
    const { ctx, t } = ctxFor(mouse('wired'));
    const v = await setPerformance(ctx, { stages: [400, 800, 1600, 3200], activeStage: 2, pollingHz: 1000 });
    expect(v).toMatchObject({ pollingHz: 1000, activeStage: 2 });
    const set = t.writes.filter((w) => w.data[0] === 0x32 && w.data[1] === 1);
    expect(set).toHaveLength(1);
    expect(set[0]!.data[6]).toBe(1);
  });
  it('a complete config keeps the stage colours the device reports', async () => {
    const dpi = U.buildDpiReport({ pollingHz: 1000, active: 0, stages: [{ dpi: 200, color: [255, 0, 0] }, { dpi: 400, color: [0, 0, 255] }] });
    const { ctx } = ctxFor(mouse(), universalResponder({ '32:2': (r) => [ackFor(r), dpi] }));
    const v = await setPerformance(ctx, { stages: [800, 1600], activeStage: 1, pollingHz: 500 });
    expect(v.stages.map((s) => s.color)).toEqual(['#ff0000', '#0000ff']);
  });
  it('rejects out-of-range DPI and unsupported polling before opening', async () => {
    const { ctx, opened } = ctxFor(mouse());
    await expect(setPerformance(ctx, { stages: [30000] })).rejects.toMatchObject({ code: 'VALIDATION', hint: expect.stringContaining('26000') });
    await expect(setPerformance(ctx, { stages: [425] })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(setPerformance(ctx, { pollingHz: 2000 })).rejects.toMatchObject({ hint: expect.stringContaining('1000') });
    expect(opened()).toBe(0);
  });
  it('reads current config from the device (0x33/2)', async () => {
    const dpi = U.buildDpiReport({ pollingHz: 500, active: 0, stages: [{ dpi: 1600, color: [1, 2, 3] }] });
    const { ctx } = ctxFor(mouse(), universalResponder({ '32:2': (r) => [ackFor(r), dpi] }));
    expect(await getPerformance(ctx)).toEqual({ device: 'haste2:dongle', pollingHz: 500, activeStage: 1, stages: [{ stage: 1, dpi: 1600, color: '#010203' }] });
  });
  it('partial update merges with what the device reports', async () => {
    const dpi = U.buildDpiReport({ pollingHz: 500, active: 0, stages: [{ dpi: 800, color: [9, 9, 9] }, { dpi: 1600, color: [8, 8, 8] }] });
    const { ctx, t } = ctxFor(mouse(), universalResponder({ '32:2': (r) => [ackFor(r), dpi] }));
    const v = await setPerformance(ctx, { pollingHz: 1000 });
    expect(v.stages.map((s) => s.dpi)).toEqual([800, 1600]);
    expect(t.writes.at(-1)!.data[4]).toBe(0x08);
  });
  it('partial update without a readable device asks for all values', async () => {
    const { ctx } = ctxFor(mouse());
    await expect(setPerformance(ctx, { pollingHz: 500 })).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
  it('keyboard has no performance capability', async () => {
    const { ctx } = ctxFor(keyboard());
    await expect(getPerformance(ctx)).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});

describe('battery service', () => {
  it('reports level and charge state', async () => {
    const { ctx } = ctxFor(mouse(), battery(73, 1));
    expect(await getBattery(ctx)).toEqual({ device: 'haste2:dongle', connection: 'dongle', level: 73, state: 'charging' });
  });
  it('says unavailable (not 0 %) when the mouse sleeps', async () => {
    const { ctx } = ctxFor(mouse(), asleep());
    await expect(getBattery(ctx)).rejects.toMatchObject({ code: 'UNAVAILABLE', message: 'bateria indisponível: mouse inativo' });
  });
  it('says unavailable when the mouse never answers', async () => {
    const silent: Responder = { onWrite: () => [], onGetFeature: () => new Uint8Array() };
    const { ctx } = ctxFor(mouse('wired'), silent);
    await expect(getBattery(ctx)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

describe('transport safety', () => {
  it('keyboard: a missing ACK aborts before END/commit', async () => {
    const r = mkw100Responder();
    const noAck: Responder = { onWrite: r.onWrite, onGetFeature: () => new Uint8Array(FEATURE_LEN) };
    const { ctx, t } = ctxFor(keyboard(), noAck);
    await expect(applyLighting(ctx, { color: [1, 2, 3] })).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(t.writes).toHaveLength(1); // only the 0x0A begin; no pages, no END
  });
  it('mouse: failure ACK is retried 3× then aborts the sequence', async () => {
    const { ctx, t } = ctxFor(mouse(), universalResponder({ '20:5': (r) => [ackFor(r, false)] }));
    await expect(applyRemap(ctx, parseRemap({ bindings: { back: { type: 'key', key: 'F13' } } }))).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
    expect(t.writes.map((w) => w.data[0])).toEqual([0x52, 0x20, 0x20, 0x20, 0x20]); // connection check, then 4 tries
  });
  it('mouse over the cable: remap is refused before any byte (firmware rejects 0x20/0x22 there)', async () => {
    const { ctx, opened } = ctxFor(mouse('wired'));
    await expect(applyRemap(ctx, parseRemap({ bindings: { back: { type: 'key', key: 'F13' } } }))).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: expect.stringContaining('não suportado pelo cabo'),
      hint: expect.stringContaining('haste2:dongle'),
    });
    expect(opened()).toBe(0);
  });
  it('closes the transport even on failure', async () => {
    const { ctx, t } = ctxFor(mouse(), asleep());
    await getBattery(ctx).catch(() => undefined);
    expect(t.closed).toBe(true);
  });
});

describe('remapping service', () => {
  it('mouse: back → F13 (live only)', async () => {
    const { ctx, t } = ctxFor(mouse());
    const r = await applyRemap(ctx, parseRemap({ bindings: { back: { type: 'key', key: 'F13' } } }));
    expect(r).toMatchObject({ bindings: 1, macros: 0, persisted: false });
    expect(t.writes.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`)).toEqual(['52:1', '20:5', '20:1', '20:2', '22:7']);
  });
  it('mouse: save writes profile then live', async () => {
    const { ctx, t } = ctxFor(mouse());
    await applyRemap(ctx, parseRemap({ save: true, bindings: { forward: { type: 'dpi', fn: 'cycle-up' } } }));
    const masks = t.writes.filter((w) => w.data[0] === 0x20 && w.data[1] === 5).map((w) => w.data[2]);
    expect(masks).toEqual([1, 0]);
  });
  it('protects the left click', () => {
    const file = parseRemap({ bindings: { left: { type: 'disabled' } } });
    expect(() => compileMouse(file)).toThrow(/--allow-left-click/);
    expect(compileMouse(file, { allowLeftClick: true }).entries).toEqual([[4, 1, 0, 0]]);
  });
  it('macro on mouse button becomes a macro group', () => {
    const plan = compileMouse(parseRemap({
      bindings: { forward: { type: 'macro', macro: 'cp' } },
      macros: { cp: { steps: [{ down: 'LCtrl' }, { tap: 'C' }, { delay: 50 }, { up: 'LCtrl' }] } },
    }));
    expect(plan.entries).toEqual([]);
    expect(plan.groups[0]!.actions.map((a) => [a.code, a.pressed, a.delayMs])).toEqual([[0xe0, true, 30], [6, true, 30], [6, false, 50], [0xe0, false, 30]]);
  });
  it('validates the whole file and points at the bad entry, sending nothing', async () => {
    const { ctx, opened } = ctxFor(mouse());
    const file = parseRemap({ bindings: { back: { type: 'key', key: 'F13' }, forward: { type: 'key', key: 'NotAKey' } } });
    await expect(applyRemap(ctx, file)).rejects.toThrow(/bindings\.forward: tecla desconhecida/);
    expect(opened()).toBe(0);
    expect(() => parseRemap({ bindings: { back: { type: 'teleport' } } })).toThrow(/bindings\.back/);
  });
  it('keyboard: remap and macros are unsupported and send nothing', async () => {
    expect(keyboard().descriptor.capabilities.has('remap')).toBe(false);
    expect(keyboard().descriptor.capabilities.has('macros')).toBe(false);
    const { ctx, opened } = ctxFor(keyboard());
    const file = parseRemap({ bindings: { F10: { type: 'macro', macro: 'm' } }, macros: { m: { steps: [{ tap: 'A' }] } } });
    await expect(applyRemap(ctx, file)).rejects.toMatchObject({ code: 'UNSUPPORTED', message: /não suportado neste dispositivo/ });
    expect(opened()).toBe(0);
  });
  it('reset: mouse buttons/macros, factory, keyboard', async () => {
    const m = ctxFor(mouse());
    await resetDefaults(m.ctx);
    expect(m.t.writes[0]!.data[0]).toBe(0x52); // dongle: connection check first
    const mw = m.t.writes.slice(1);
    expect(mw.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`)).toEqual([
      '20:5', '22:7', '20:5', '22:7', // clear profile 1, then live
      '20:5', '20:1', '20:2', // factory bindings written to profile 1…
      '20:5', '20:1', '20:2', // …and live (the reset commands alone only apply after a power cycle)
    ]);
    const masks = mw.map((w) => w.data[2]);
    expect(masks).toEqual([1, 1, 0, 0, 1, 1, 0, 0, 0, 0]); // 20:2 carries the page index at [2]
    expect(mw[6]!.data.subarray(4, 8)).toEqual(new Uint8Array([U.FN.MOUSE, U.BUTTONS.left, 0x01, U.MOUSE_SECTION.CLICK]));
    const f = ctxFor(mouse('wired'));
    await resetDefaults(f.ctx, { factory: true });
    expect(f.t.writes.map((w) => `${w.data[0]!.toString(16)}:${w.data[1]}`)).toEqual(['10:2']);
    const k = ctxFor(keyboard());
    expect(await resetDefaults(k.ctx)).toMatchObject({ reset: 'lighting' });
    const kcmds = new Set(k.t.writes.map((w) => w.data[2]));
    expect(kcmds.has(CMD.LIGHTING)).toBe(true);
    for (const c of [CMD.UNLOCK, CMD.KEYMATRIX, CMD.MACRO]) expect(kcmds.has(c)).toBe(false);
    const w = ctxFor(mouse('wired'));
    await expect(resetDefaults(w.ctx)).rejects.toMatchObject({ code: 'UNSUPPORTED', hint: expect.stringContaining('dongle') });
    expect(w.opened()).toBe(0);
    await expect(resetDefaults(ctxFor(keyboard()).ctx, { factory: true })).rejects.toMatchObject({ code: 'UNSUPPORTED' });
  });
});

describe('probe (list status)', () => {
  it('dongle with sleeping mouse → mouse-unavailable', async () => {
    expect((await probe(ctxFor(mouse(), asleep()).ctx)).status).toBe('mouse-unavailable');
  });
  it('device open failure → in-use', async () => {
    const { ctx } = ctxFor(mouse());
    const { HxError } = await import('../src/errors.js');
    ctx.open = async () => { throw new HxError('IN_USE', 'x', 'feche o NGENUITY'); };
    expect(await probe(ctx)).toEqual({ status: 'in-use', detail: 'feche o NGENUITY' });
  });
  it('keyboard info', async () => {
    expect((await probe(ctxFor(keyboard()).ctx)).status).toBe('ok');
  });
});
