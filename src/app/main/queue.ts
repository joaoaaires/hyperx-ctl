import { HxError } from '../../errors.js';

interface Job {
  fn: () => Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
}

interface Lane {
  running: boolean;
  waiting: Job[];
}

/**
 * One mutex per device id: monitor reads, manual reads and writes to the same peripheral never
 * overlap. Jobs run in arrival order; nothing is dropped or merged.
 */
export class DeviceQueue {
  private readonly lanes = new Map<string, Lane>();

  run<T>(id: string, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const lane = this.lane(id);
      lane.waiting.push({ fn, resolve: resolve as (v: unknown) => void, reject });
      void this.pump(id, lane);
    });
  }

  /** Something is running or waiting for this device. */
  busy(id: string): boolean {
    const lane = this.lanes.get(id);
    return !!lane && (lane.running || lane.waiting.length > 0);
  }

  /** Device gone: jobs that have not started fail with NOT_FOUND. The running one finishes on its own. */
  discard(id: string): void {
    const lane = this.lanes.get(id);
    if (!lane) return;
    const dropped = lane.waiting.splice(0);
    for (const j of dropped) j.reject(new HxError('NOT_FOUND', `${id} foi desconectado`));
    if (!lane.running) this.lanes.delete(id);
  }

  /** App quitting: discard everything. */
  clear(): void {
    for (const id of [...this.lanes.keys()]) this.discard(id);
  }

  private lane(id: string): Lane {
    let lane = this.lanes.get(id);
    if (!lane) {
      lane = { running: false, waiting: [] };
      this.lanes.set(id, lane);
    }
    return lane;
  }

  private async pump(id: string, lane: Lane): Promise<void> {
    if (lane.running) return;
    const job = lane.waiting.shift();
    if (!job) {
      if (this.lanes.get(id) === lane) this.lanes.delete(id);
      return;
    }
    lane.running = true;
    try {
      job.resolve(await job.fn());
    } catch (e) {
      job.reject(e);
    } finally {
      lane.running = false;
      void this.pump(id, lane);
    }
  }
}
