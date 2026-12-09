import { discover, type DiscoveredDevice, type HidInfo } from '../../devices/discovery.js';
import { HxError } from '../../errors.js';
import { initialSnapshot } from '../../services/snapshot.js';
import type { DeviceSnapshot } from '../../services/snapshot-types.js';
import type { DeviceQueue } from './queue.js';

export type MonitorEvent =
  | { type: 'attached'; snapshot: DeviceSnapshot }
  | { type: 'detached'; id: string; model: string; kind: DeviceSnapshot['kind'] }
  | { type: 'updated'; snapshot: DeviceSnapshot }
  /** Mouse became available / unavailable (dongle: woke up, fell asleep, cable plugged…). */
  | { type: 'availability'; snapshot: DeviceSnapshot; available: boolean };

export interface MonitorDeps {
  /** HID enumeration only: never opens a device. */
  enumerate: () => Promise<HidInfo[]>;
  /** Read-only state read (getDeviceState); always called through the queue. */
  readState: (device: DiscoveredDevice) => Promise<DeviceSnapshot>;
  queue: DeviceQueue;
  now?: () => number;
}

/** Periodic re-read of the mouse (ms): connection while unavailable, battery while available. */
export const INTERVALS = {
  normal: { unavailable: 5_000, available: 60_000 },
  ngenuity: { unavailable: 30_000, available: 120_000 },
} as const;

export const ENUMERATE_MS = 1_000;

interface Entry {
  device: DiscoveredDevice;
  snapshot: DeviceSnapshot;
  nextRefresh: number;
  refreshing?: Promise<DeviceSnapshot>;
}

/**
 * Detects attach / detach by enumerating HID devices (node-hid has no hotplug events) and keeps a
 * snapshot of each supported peripheral up to date. Every device access goes through the queue.
 */
export class DeviceMonitor {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<(e: MonitorEvent) => void>();
  private readonly inflight = new Set<Promise<unknown>>();
  private readonly now: () => number;
  private ngenuity = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private ticking = false;

  constructor(private readonly deps: MonitorDeps) {
    this.now = deps.now ?? Date.now;
  }

  on(listener: (e: MonitorEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshots(): DeviceSnapshot[] {
    return [...this.entries.values()].map((e) => e.snapshot);
  }

  device(id: string): DiscoveredDevice | undefined {
    return this.entries.get(id)?.device;
  }

  /** Longer intervals while NGENUITY runs, to compete less with it for the device. */
  setNgenuityRunning(running: boolean): void {
    if (running === this.ngenuity) return;
    this.ngenuity = running;
    for (const e of this.entries.values()) if (Number.isFinite(e.nextRefresh)) e.nextRefresh = this.now() + this.interval(e.snapshot);
  }

  start(intervalMs = ENUMERATE_MS): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }

  /** Stops polling and waits for running reads. */
  async stop(): Promise<void> {
    clearInterval(this.timer);
    this.timer = undefined;
    await this.idle();
  }

  /** Resolves when no read started by the monitor is running. */
  async idle(): Promise<void> {
    while (this.inflight.size) await Promise.allSettled([...this.inflight]);
  }

  /** One enumeration: diff ids, emit attach/detach, start due refreshes (not awaited). */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      let list: HidInfo[];
      try {
        list = await this.deps.enumerate();
      } catch {
        return; // keep the last known set
      }
      const found = new Map(discover(list).devices.map((d) => [d.id, d]));
      for (const [id, e] of this.entries) {
        const now = found.get(id);
        if (!now || now.path !== e.device.path) this.detach(id, e);
      }
      for (const [id, d] of found) if (!this.entries.has(id)) this.attach(d);
      const t = this.now();
      for (const [id, e] of this.entries) if (!e.refreshing && t >= e.nextRefresh) this.track(this.refresh(id).catch(() => undefined));
    } finally {
      this.ticking = false;
    }
  }

  /** Re-read one device now (manual "atualizar", after writes, periodic). */
  refresh(id: string): Promise<DeviceSnapshot> {
    const e = this.entries.get(id);
    if (!e) return Promise.reject(new HxError('NOT_FOUND', `${id} não está conectado`));
    if (e.refreshing) return e.refreshing;
    const p = this.deps.queue
      .run(id, () => this.deps.readState(e.device))
      .then((next) => {
        if (this.entries.get(id) !== e) return next; // detached meanwhile
        const prev = e.snapshot;
        e.snapshot = merge(prev, next);
        e.nextRefresh = e.device.descriptor.kind === 'mouse' ? this.now() + this.interval(e.snapshot) : Infinity;
        this.emit({ type: 'updated', snapshot: e.snapshot });
        const was = prev.status === 'ok';
        const is = e.snapshot.status === 'ok';
        if (prev.status !== 'reading' && was !== is && e.device.descriptor.kind === 'mouse') {
          this.emit({ type: 'availability', snapshot: e.snapshot, available: is });
        }
        return e.snapshot;
      })
      .finally(() => {
        if (e.refreshing === p) e.refreshing = undefined;
      });
    e.refreshing = p;
    return p;
  }

  private interval(s: DeviceSnapshot): number {
    const set = this.ngenuity ? INTERVALS.ngenuity : INTERVALS.normal;
    return s.status === 'ok' ? set.available : set.unavailable;
  }

  private attach(device: DiscoveredDevice): void {
    const e: Entry = { device, snapshot: initialSnapshot(device), nextRefresh: Infinity };
    this.entries.set(device.id, e);
    this.emit({ type: 'attached', snapshot: e.snapshot });
    this.track(this.refresh(device.id).catch(() => undefined));
  }

  private detach(id: string, e: Entry): void {
    this.entries.delete(id);
    this.deps.queue.discard(id);
    this.emit({ type: 'detached', id, model: e.device.descriptor.name, kind: e.device.descriptor.kind });
  }

  private track(p: Promise<unknown>): void {
    this.inflight.add(p);
    void p.finally(() => this.inflight.delete(p));
  }

  private emit(e: MonitorEvent): void {
    for (const l of this.listeners) {
      try {
        l(e);
      } catch {
        // a listener must not break the monitor
      }
    }
  }
}

/** A failed read keeps the last values read, marked stale, so the UI still shows them. */
export function merge(prev: DeviceSnapshot, next: DeviceSnapshot): DeviceSnapshot {
  if (next.status === 'ok') return next;
  const carried: Partial<DeviceSnapshot> = {};
  if (!next.battery && prev.battery) carried.battery = prev.battery;
  if (!next.performance && prev.performance) carried.performance = prev.performance;
  if (!next.layout && prev.layout) carried.layout = prev.layout;
  if (prev.readAt && prev.firmware !== next.firmware && prev.status === 'ok') carried.firmware = prev.firmware;
  return Object.keys(carried).length ? { ...next, ...carried, stale: true } : next;
}
