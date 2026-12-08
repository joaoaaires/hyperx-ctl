import { HxError } from '../errors.js';
import type { Transport } from './transport.js';

type HIDAsync = import('node-hid').HIDAsync;

/** Real transport over node-hid (hidapi). Opened by device path, never by VID/PID alone. */
export class HidTransport implements Transport {
  private constructor(private readonly dev: HIDAsync) {}

  static async open(path: string): Promise<HidTransport> {
    const { HIDAsync } = await import('node-hid');
    try {
      return new HidTransport(await HIDAsync.open(path, { nonExclusive: true }));
    } catch (e) {
      throw new HxError(
        'IN_USE',
        `não foi possível abrir o dispositivo (${(e as Error).message})`,
        'feche o HyperX NGENUITY (e o processo NGenuity2Helper.exe) e tente de novo',
      );
    }
  }

  async sendFeature(data: Uint8Array): Promise<void> {
    await this.io(() => this.dev.sendFeatureReport(Buffer.from(data)));
  }

  async getFeature(reportId: number, length: number): Promise<Uint8Array> {
    return new Uint8Array(await this.io(() => this.dev.getFeatureReport(reportId, length)));
  }

  async write(data: Uint8Array): Promise<void> {
    await this.io(() => this.dev.write(Buffer.from(data)));
  }

  async read(timeoutMs: number): Promise<Uint8Array | null> {
    const buf = await this.io(() => this.dev.read(timeoutMs));
    return buf && buf.length > 0 ? new Uint8Array(buf) : null;
  }

  async close(): Promise<void> {
    await this.dev.close().catch(() => undefined);
  }

  private async io<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      throw new HxError('BAD_RESPONSE', `erro de comunicação HID: ${(e as Error).message}`);
    }
  }
}
