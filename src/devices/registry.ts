import { createMkw100Policy } from './alloy-mkw100/protocol.js';
import { mkw100Responder } from './alloy-mkw100/session.js';
import { universalPolicy } from './pulsefire-haste2-wireless/protocol.js';
import { universalResponder } from './pulsefire-haste2-wireless/session.js';
import type { CommandPolicy } from '../transport/transport.js';
import type { Responder } from '../transport/test-transports.js';

export type Connection = 'wired' | 'dongle';
export type Capability = 'lighting' | 'performance' | 'battery' | 'remap' | 'macros';
export type ModelId = 'alloy-mkw100' | 'pulsefire-haste2-wireless';

export interface UsbMatch {
  vendorId: number;
  productId: number;
  interface: number;
  connection: Connection;
}

export interface DeviceDescriptor {
  id: ModelId;
  name: string;
  kind: 'keyboard' | 'mouse';
  aliases: readonly string[];
  matches: readonly UsbMatch[];
  /** DFU / bootloader identities: listed but never opened. */
  forbidden: readonly { vendorId: number; productId: number }[];
  capabilities: ReadonlySet<Capability>;
  /** Fresh allowlist policy (may be stateful) for each opened session. */
  policy: () => CommandPolicy;
  responder: () => Responder;
}

export const ALLOY_MKW100: DeviceDescriptor = {
  id: 'alloy-mkw100',
  name: 'HyperX Alloy MKW100',
  kind: 'keyboard',
  aliases: ['mkw100', 'keyboard', 'teclado'],
  matches: [
    { vendorId: 0x03f0, productId: 0x0b8f, interface: 0, connection: 'wired' },
    { vendorId: 0x0951, productId: 0x1756, interface: 0, connection: 'wired' },
  ],
  forbidden: [{ vendorId: 0x03f0, productId: 0x0c8f }],
  // No 'remap'/'macros': on fw 2102 the keyboard ACKs 0xAB but refuses 0x02/0x08/0x0C without the
  // handshake NGENUITY sends after it (see docs/protocol/alloy-mkw100.md).
  capabilities: new Set<Capability>(['lighting']),
  policy: createMkw100Policy,
  responder: mkw100Responder,
};

export const PULSEFIRE_HASTE2_WIRELESS: DeviceDescriptor = {
  id: 'pulsefire-haste2-wireless',
  name: 'HyperX Pulsefire Haste 2 Wireless',
  kind: 'mouse',
  aliases: ['haste2', 'pf009', 'mouse'],
  matches: [
    { vendorId: 0x03f0, productId: 0x0f98, interface: 2, connection: 'dongle' },
    { vendorId: 0x03f0, productId: 0x0d97, interface: 2, connection: 'wired' },
  ],
  forbidden: [
    { vendorId: 0x03f0, productId: 0x0199 },
    { vendorId: 0x03f0, productId: 0x0e97 },
  ],
  capabilities: new Set<Capability>(['lighting', 'performance', 'battery', 'remap', 'macros']),
  policy: () => universalPolicy,
  responder: () => universalResponder(),
};

export const DESCRIPTORS: readonly DeviceDescriptor[] = [ALLOY_MKW100, PULSEFIRE_HASTE2_WIRELESS];
