import { discover, type DiscoveredDevice } from '../src/devices/discovery.js';
import type { Responder } from '../src/transport/test-transports.js';
import { MockTransport } from '../src/transport/test-transports.js';
import { guarded } from '../src/transport/transport.js';
import type { ServiceContext } from '../src/services/context.js';
import { memoryStateStore } from '../src/state.js';

export const keyboard = (): DiscoveredDevice =>
  discover([{ vendorId: 0x03f0, productId: 0x0b8f, interface: 0, path: 'kb', release: 0x0100 }]).devices[0]!;
export const mouse = (conn: 'dongle' | 'wired' = 'dongle'): DiscoveredDevice =>
  discover([{ vendorId: 0x03f0, productId: conn === 'dongle' ? 0x0f98 : 0x0d97, interface: 2, path: 'm', release: 0x4104 }]).devices[0]!;

export function ctxFor(device: DiscoveredDevice, responder?: Responder, timeoutMs = 60) {
  const t = new MockTransport(responder ?? device.descriptor.responder());
  let opened = 0;
  const state = memoryStateStore();
  const ctx: ServiceContext = {
    device,
    open: async () => {
      opened++;
      return guarded(t, device.descriptor.policy());
    },
    timeoutMs,
    dryRun: false,
    state,
  };
  return { ctx, t, state, opened: () => opened };
}
