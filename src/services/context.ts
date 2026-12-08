import { Mkw100Session } from '../devices/alloy-mkw100/session.js';
import type { DiscoveredDevice } from '../devices/discovery.js';
import type { Capability } from '../devices/registry.js';
import { buildGetConnection, parseConnection, RSP } from '../devices/pulsefire-haste2-wireless/protocol.js';
import { UniversalSession } from '../devices/pulsefire-haste2-wireless/session.js';
import { HxError, unsupported } from '../errors.js';
import type { StateStore } from '../state.js';
import type { Transport } from '../transport/transport.js';

export interface ServiceContext {
  device: DiscoveredDevice;
  /** Opened lazily, only after all validation passed (so invalid input never sends a byte). */
  open: () => Promise<Transport>;
  timeoutMs: number;
  dryRun: boolean;
  state: StateStore;
}

export function requireCapability(ctx: ServiceContext, cap: Capability, what: string): void {
  if (!ctx.device.descriptor.capabilities.has(cap)) {
    throw unsupported(`${what}: não suportado neste dispositivo (${ctx.device.descriptor.name})`);
  }
}

export async function withTransport<T>(ctx: ServiceContext, fn: (t: Transport) => Promise<T>): Promise<T> {
  const t = await ctx.open();
  try {
    return await fn(t);
  } finally {
    await t.close();
  }
}

export const mkw100 = (ctx: ServiceContext, t: Transport) => new Mkw100Session(t, { timeoutMs: ctx.timeoutMs });
export const universal = (ctx: ServiceContext, t: Transport) => new UniversalSession(t, { timeoutMs: ctx.timeoutMs });

/** Mouse via dongle: refuse writes when the mouse is off, asleep or out of range. */
export async function ensureMouseOnline(ctx: ServiceContext, s: UniversalSession): Promise<void> {
  if (ctx.device.connection !== 'dongle') return;
  let connected = false;
  try {
    connected = parseConnection(await s.query(buildGetConnection(), RSP.CONNECTION, 1)).connected;
  } catch (e) {
    if (!(e instanceof HxError && e.code === 'TIMEOUT')) throw e;
  }
  if (!connected) {
    throw new HxError('UNAVAILABLE', 'mouse indisponível: conectado pelo cabo (o dongle fica inativo), desligado, dormindo ou fora de alcance', 'se o cabo estiver conectado use --device haste2:wired; senão mexa o mouse para acordá-lo e tente de novo');
  }
}
