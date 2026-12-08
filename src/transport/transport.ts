import { HxError } from '../errors.js';

/**
 * The only surface that touches a device. Buffers always include the report ID in byte 0,
 * exactly like hidapi / HidD_SetFeature expect.
 */
export interface Transport {
  /** SET_REPORT(feature). */
  sendFeature(data: Uint8Array): Promise<void>;
  /** GET_REPORT(feature). Returned buffer starts with the report ID. */
  getFeature(reportId: number, length: number): Promise<Uint8Array>;
  /** Output report (interrupt OUT / SET_REPORT(output)). */
  write(data: Uint8Array): Promise<void>;
  /** Next input report, or null after timeoutMs. */
  read(timeoutMs: number): Promise<Uint8Array | null>;
  close(): Promise<void>;
}

export type WriteKind = 'feature' | 'output';

/** Returns null when the buffer may be sent, or a reason string when it must be refused. */
export type CommandPolicy = (kind: WriteKind, data: Uint8Array) => string | null;

/** Wraps a transport so that every write is checked against the device's command allowlist. */
export function guarded(inner: Transport, policy: CommandPolicy): Transport {
  const check = (kind: WriteKind, data: Uint8Array) => {
    const reason = policy(kind, data);
    if (reason) throw new HxError('FORBIDDEN', `comando bloqueado pela allowlist: ${reason}`);
  };
  return {
    sendFeature: async (d) => {
      check('feature', d);
      return inner.sendFeature(d);
    },
    getFeature: (id, len) => inner.getFeature(id, len),
    write: async (d) => {
      check('output', d);
      return inner.write(d);
    },
    read: (t) => inner.read(t),
    close: () => inner.close(),
  };
}

export const toHex = (d: Uint8Array) => Buffer.from(d).toString('hex').replace(/(..)(?!$)/g, '$1 ');

export const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());
