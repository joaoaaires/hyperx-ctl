import { HxError } from '../../errors.js';
import { sleep, toHex, type Transport } from '../../transport/transport.js';
import type { Responder } from '../../transport/test-transports.js';
import { CMD, FEATURE_LEN, deviceInfoRequest, endStep, isAck, parseDeviceInfo, type Step } from './protocol.js';

export interface SessionOptions {
  timeoutMs: number;
  pollMs?: number;
}

/** Runs MKW100 step lists. Aborts at the first failed ACK, so no later commit/apply is ever sent. */
export class Mkw100Session {
  constructor(
    private readonly t: Transport,
    private readonly opts: SessionOptions,
  ) {}

  async run(steps: readonly Step[]): Promise<void> {
    for (const step of steps) {
      await this.t.sendFeature(step.data);
      await sleep(step.delayMs);
      if (step.ack !== undefined) await this.waitAck(step.ack);
    }
  }

  async deviceInfo() {
    await this.run([deviceInfoRequest()]);
    const rsp = await this.t.getFeature(0, FEATURE_LEN);
    await sleep(10);
    await this.t.getFeature(0, FEATURE_LEN);
    const info = parseDeviceInfo(rsp);
    await this.run([endStep()]);
    return info;
  }

  private async waitAck(cmd: number): Promise<void> {
    const deadline = Date.now() + this.opts.timeoutMs;
    let last: Uint8Array | undefined;
    for (;;) {
      last = await this.t.getFeature(0, FEATURE_LEN);
      if (isAck(last, cmd)) return;
      if (Date.now() >= deadline) break;
      await sleep(this.opts.pollMs ?? 7);
    }
    throw new HxError(
      'TIMEOUT',
      `teclado não confirmou o comando 0x${cmd.toString(16)} em ${this.opts.timeoutMs} ms (última resposta: ${toHex(last.subarray(0, 8))})`,
    );
  }
}

/** Dry-run / test responder: echoes an ACK for the last command frame. */
export function mkw100Responder(): Responder {
  let lastCmd = 0;
  return {
    onWrite(_kind, d) {
      if (d[1] === 0x04 && d[2] !== undefined && Object.values(CMD).includes(d[2] as never)) lastCmd = d[2];
      return [];
    },
    onGetFeature() {
      const r = new Uint8Array(FEATURE_LEN);
      r[1] = 0x04;
      r[2] = lastCmd;
      r[4] = 1;
      return r;
    },
  };
}
