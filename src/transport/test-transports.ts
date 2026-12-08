import { toHex, type Transport } from './transport.js';

export interface TrafficEntry {
  dir: 'FEAT_SET' | 'FEAT_GET' | 'OUT' | 'IN';
  data: Uint8Array;
}

/**
 * Synthesises device answers so a dry run walks exactly the same code path as a real run.
 * Each device module provides one (it knows what an ACK looks like).
 */
export interface Responder {
  /** Called after every feature/output write; may enqueue input reports. */
  onWrite(kind: 'feature' | 'output', data: Uint8Array): Uint8Array[];
  /** Answer to GET_REPORT(feature). */
  onGetFeature(reportId: number, length: number): Uint8Array;
}

/** Records traffic in memory and answers through a Responder. Base for dry-run and tests. */
export class MockTransport implements Transport {
  readonly traffic: TrafficEntry[] = [];
  private readonly inbox: Uint8Array[] = [];
  closed = false;

  constructor(private readonly responder: Responder) {}

  /** Queue an unsolicited input report (e.g. a notification). */
  push(report: Uint8Array): void {
    this.inbox.push(report);
  }

  get writes(): TrafficEntry[] {
    return this.traffic.filter((t) => t.dir === 'FEAT_SET' || t.dir === 'OUT');
  }

  async sendFeature(data: Uint8Array): Promise<void> {
    this.record('FEAT_SET', data);
    this.inbox.push(...this.responder.onWrite('feature', data));
  }

  async getFeature(reportId: number, length: number): Promise<Uint8Array> {
    const data = this.responder.onGetFeature(reportId, length);
    this.record('FEAT_GET', data);
    return data;
  }

  async write(data: Uint8Array): Promise<void> {
    this.record('OUT', data);
    this.inbox.push(...this.responder.onWrite('output', data));
  }

  async read(timeoutMs: number): Promise<Uint8Array | null> {
    const next = this.inbox.shift() ?? null;
    if (next) this.record('IN', next);
    else await new Promise((r) => setTimeout(r, Math.min(timeoutMs, 5)));
    return next;
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  protected record(dir: TrafficEntry['dir'], data: Uint8Array): void {
    this.traffic.push({ dir, data: new Uint8Array(data) });
  }
}

/** Prints every report that would be written; nothing reaches the device. */
export class DryRunTransport extends MockTransport {
  constructor(
    responder: Responder,
    private readonly sink: (line: string) => void = (l) => process.stderr.write(l + '\n'),
  ) {
    super(responder);
  }

  protected override record(dir: TrafficEntry['dir'], data: Uint8Array): void {
    super.record(dir, data);
    if (dir === 'FEAT_SET' || dir === 'OUT') this.sink(`[dry-run] ${dir.padEnd(8)} ${toHex(data)}`);
  }
}
