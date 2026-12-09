import { describe, expect, it } from 'vitest';
import { DeviceMonitor, INTERVALS, type MonitorEvent } from '../../src/app/main/monitor.js';
import { DeviceQueue } from '../../src/app/main/queue.js';
import type { DiscoveredDevice, HidInfo } from '../../src/devices/discovery.js';
import { initialSnapshot } from '../../src/services/snapshot.js';
import type { DeviceSnapshot } from '../../src/services/snapshot-types.js';

const KB: HidInfo = { vendorId: 0x03f0, productId: 0x0b8f, interface: 0, path: 'kb', release: 0x0105 };
const DONGLE: HidInfo = { vendorId: 0x03f0, productId: 0x0f98, interface: 2, path: 'dg', release: 0x4100 };
const WIRED: HidInfo = { vendorId: 0x03f0, productId: 0x0d97, interface: 2, path: 'wd', release: 0x1100 };
const OTHER: HidInfo = { vendorId: 0x17ef, productId: 0x60ac, interface: 0, path: 'lenovo', release: 0x0100 };

function harness() {
  const list: HidInfo[] = [];
  let now = 1_000_000;
  const reads: string[] = [];
  /** What the next read of each device returns. */
  const answer = new Map<string, Partial<DeviceSnapshot>>();
  const readState = async (d: DiscoveredDevice): Promise<DeviceSnapshot> => {
    reads.push(d.id);
    const a = answer.get(d.id) ?? { status: 'ok' };
    return { ...initialSnapshot(d), status: 'ok', readAt: now, ...a };
  };
  const queue = new DeviceQueue();
  const monitor = new DeviceMonitor({ enumerate: async () => [...list], readState, queue, now: () => now });
  const events: MonitorEvent[] = [];
  monitor.on((e) => events.push(e));
  const tick = async () => {
    await monitor.tick();
    await monitor.idle();
  };
  return {
    list,
    monitor,
    events,
    reads,
    answer,
    queue,
    tick,
    advance: (ms: number) => void (now += ms),
    types: () => events.map((e) => `${e.type}:${'snapshot' in e ? e.snapshot.id : e.id}`),
  };
}

describe('DeviceMonitor: attach / detach', () => {
  it('mouse cable plugged in → attached on the next tick, then read once', async () => {
    const h = harness();
    await h.tick();
    expect(h.events).toEqual([]);
    h.list.push(WIRED);
    await h.tick(); // well within the 3-tick (3 s) budget
    expect(h.types()).toEqual(['attached:haste2:wired', 'updated:haste2:wired']);
    expect(h.events[0]).toMatchObject({ snapshot: { status: 'reading' } });
    expect(h.monitor.snapshots().map((s) => [s.id, s.status])).toEqual([['haste2:wired', 'ok']]);
    expect(h.reads).toEqual(['haste2:wired']);
  });

  it('keyboard unplugged → detached and its pending jobs discarded', async () => {
    const h = harness();
    h.list.push(KB);
    await h.tick();
    h.list.length = 0;
    await h.tick();
    expect(h.events.at(-1)).toEqual({ type: 'detached', id: 'mkw100:wired', model: 'HyperX Alloy MKW100', kind: 'keyboard' });
    expect(h.monitor.snapshots()).toEqual([]);
    await expect(h.monitor.refresh('mkw100:wired')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('unsupported devices are ignored', async () => {
    const h = harness();
    h.list.push(OTHER);
    await h.tick();
    h.list.length = 0;
    await h.tick();
    expect(h.events).toEqual([]);
    expect(h.reads).toEqual([]);
  });

  it('a failed enumeration keeps the last known set', async () => {
    const h = harness();
    h.list.push(KB);
    await h.tick();
    const monitor = new DeviceMonitor({
      enumerate: async () => {
        throw new Error('hid');
      },
      readState: async () => {
        throw new Error('unused');
      },
      queue: h.queue,
    });
    await monitor.tick();
    expect(h.monitor.snapshots()).toHaveLength(1);
  });

  it('the same device on a new path (replugged between ticks) is detached and attached again', async () => {
    const h = harness();
    h.list.push(DONGLE);
    await h.tick();
    h.list[0] = { ...DONGLE, path: 'dg2' };
    await h.tick();
    expect(h.types()).toEqual(['attached:haste2:dongle', 'updated:haste2:dongle', 'detached:haste2:dongle', 'attached:haste2:dongle', 'updated:haste2:dongle']);
  });
});

describe('DeviceMonitor: dongle availability and battery', () => {
  it('unavailable mouse is re-checked every 5 s; waking up emits availability', async () => {
    const h = harness();
    h.answer.set('haste2:dongle', { status: 'mouse-unavailable' });
    h.list.push(DONGLE);
    await h.tick();
    expect(h.reads).toHaveLength(1);
    h.advance(1_000);
    await h.tick();
    expect(h.reads).toHaveLength(1); // not due yet
    h.answer.set('haste2:dongle', { status: 'ok', battery: { level: 80, state: 'discharging' } });
    h.advance(INTERVALS.normal.unavailable);
    await h.tick();
    expect(h.reads).toHaveLength(2);
    expect(h.events.at(-1)).toMatchObject({ type: 'availability', available: true, snapshot: { status: 'ok' } });
  });

  it('available mouse: battery re-read every 60 s; sleeping keeps the last values (stale)', async () => {
    const h = harness();
    h.answer.set('haste2:dongle', { status: 'ok', battery: { level: 80, state: 'discharging' } });
    h.list.push(DONGLE);
    await h.tick();
    h.answer.set('haste2:dongle', { status: 'ok', battery: { level: 79, state: 'discharging' } });
    h.advance(INTERVALS.normal.unavailable);
    await h.tick();
    expect(h.reads).toHaveLength(1);
    h.advance(INTERVALS.normal.available);
    await h.tick();
    expect(h.monitor.snapshots()[0]!.battery).toEqual({ level: 79, state: 'discharging' });
    h.answer.set('haste2:dongle', { status: 'mouse-unavailable' });
    h.advance(INTERVALS.normal.available);
    await h.tick();
    const s = h.monitor.snapshots()[0]!;
    expect(s).toMatchObject({ status: 'mouse-unavailable', stale: true, battery: { level: 79 } });
    expect(h.events.at(-1)).toMatchObject({ type: 'availability', available: false });
  });

  it('wired mouse battery is refreshed periodically too; the keyboard is not', async () => {
    const h = harness();
    h.list.push(WIRED, KB);
    await h.tick();
    h.advance(INTERVALS.normal.available);
    await h.tick();
    expect(h.reads.sort()).toEqual(['haste2:wired', 'haste2:wired', 'mkw100:wired']);
  });

  it('longer intervals while NGENUITY runs', async () => {
    const h = harness();
    h.answer.set('haste2:dongle', { status: 'mouse-unavailable' });
    h.list.push(DONGLE);
    await h.tick();
    h.monitor.setNgenuityRunning(true);
    h.advance(INTERVALS.normal.unavailable);
    await h.tick();
    expect(h.reads).toHaveLength(1);
    h.advance(INTERVALS.ngenuity.unavailable);
    await h.tick();
    expect(h.reads).toHaveLength(2);
  });

  it('periodic reads go through the queue (never overlap a write)', async () => {
    const h = harness();
    h.list.push(WIRED);
    await h.tick();
    let release!: () => void;
    const write = h.queue.run('haste2:wired', () => new Promise<void>((r) => (release = r)));
    h.advance(INTERVALS.normal.available);
    await h.monitor.tick();
    await new Promise((r) => setTimeout(r, 5));
    expect(h.reads).toHaveLength(1); // waiting for the write
    release();
    await write;
    await h.monitor.idle();
    expect(h.reads).toHaveLength(2);
  });
});
