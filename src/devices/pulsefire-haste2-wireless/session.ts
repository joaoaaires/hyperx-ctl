import { HxError } from '../../errors.js';
import { sleep, type Transport } from '../../transport/transport.js';
import type { Responder } from '../../transport/test-transports.js';
import { REPORT_LEN, RSP, parseAck } from './protocol.js';

export interface SessionOptions {
  timeoutMs: number;
  /** NGENUITY waits 16 ms between Universal commands. */
  intervalMs?: number;
  retries?: number;
}

const label = (b: Uint8Array) => `0x${b[0]!.toString(16)}/${b[1]}`;

/** Sends Universal requests one by one, waiting for each ACK. Stops at the first failure. */
export class UniversalSession {
  constructor(
    private readonly t: Transport,
    private readonly opts: SessionOptions,
  ) {}

  async send(buf: Uint8Array): Promise<void> {
    const retries = this.opts.retries ?? 3;
    for (let attempt = 0; ; attempt++) {
      await this.t.write(buf);
      await sleep(this.opts.intervalMs ?? 16);
      const ok = await this.waitAck(buf);
      if (ok) return;
      if (attempt >= retries) throw new HxError('BAD_RESPONSE', `mouse recusou ${label(buf)} após ${retries + 1} tentativas`);
    }
  }

  async sendAll(bufs: readonly Uint8Array[]): Promise<void> {
    for (const b of bufs) await this.send(b);
  }

  /** Send a request and return the first input report with the given response ID and sub-ID. */
  async query(buf: Uint8Array, responseId: number, subId: number): Promise<Uint8Array> {
    await this.t.write(buf);
    const deadline = Date.now() + this.opts.timeoutMs;
    while (Date.now() < deadline) {
      const r = await this.t.read(Math.max(1, deadline - Date.now()));
      if (!r) continue;
      if (r[0] === responseId && (r[1]! & 0x3f) === subId) return r;
    }
    throw new HxError('TIMEOUT', `sem resposta para ${label(buf)} em ${this.opts.timeoutMs} ms`);
  }

  /** true = success ACK, false = failure ACK; throws on timeout. Unrelated reports are skipped. */
  private async waitAck(buf: Uint8Array): Promise<boolean> {
    const deadline = Date.now() + this.opts.timeoutMs;
    while (Date.now() < deadline) {
      const r = await this.t.read(Math.max(1, deadline - Date.now()));
      if (!r) continue;
      const ack = parseAck(r);
      if (ack && ack.reportId === buf[0] && ack.subId === buf[1]) return ack.ok;
    }
    throw new HxError('TIMEOUT', `mouse não confirmou ${label(buf)} em ${this.opts.timeoutMs} ms`);
  }
}

export function ackFor(req: Uint8Array, ok = true): Uint8Array {
  const a = new Uint8Array(REPORT_LEN);
  a[0] = RSP.ACK;
  a[1] = 1;
  a[14] = req[0]!;
  a[15] = req[1]!;
  a[16] = ok ? 0 : 1;
  return a;
}

/** Dry-run / test responder: ACKs every request and answers queries with neutral data. */
export function universalResponder(overrides: Partial<Record<string, (req: Uint8Array) => Uint8Array[]>> = {}): Responder {
  return {
    onWrite(_kind, d) {
      const key = `${d[0]!.toString(16)}:${d[1]}`;
      const custom = overrides[key];
      if (custom) return custom(d);
      const out = [ackFor(d)];
      const answer = (id: number, sub: number, fill: (b: Uint8Array) => void) => {
        const b = new Uint8Array(REPORT_LEN);
        b[0] = id;
        b[1] = sub;
        fill(b);
        out.push(b);
      };
      if (key === '52:1') answer(RSP.CONNECTION, 1, (b) => (b[2] = 1));
      if (key === '50:2') answer(RSP.BATTERY, 2, () => undefined);
      if (key === '10:1') answer(RSP.DEVICE, 1, () => undefined);
      return out;
    },
    onGetFeature: () => new Uint8Array(0),
  };
}
