import { HxError } from '../errors.js';
import { HidTransport } from '../transport/hid-transport.js';
import { DryRunTransport } from '../transport/test-transports.js';
import { guarded, type Transport } from '../transport/transport.js';
import { DESCRIPTORS, type Connection, type DeviceDescriptor } from './registry.js';

/** Subset of node-hid's Device we rely on. */
export interface HidInfo {
  vendorId: number;
  productId: number;
  path?: string | undefined;
  release: number;
  interface: number;
  usagePage?: number | undefined;
  serialNumber?: string | undefined;
}

export interface DiscoveredDevice {
  /** Stable selector, e.g. "haste2:dongle" (":2" suffix when two identical devices are present). */
  id: string;
  descriptor: DeviceDescriptor;
  connection: Connection;
  path: string;
  /** bcdDevice as hex (NGENUITY uses it as the firmware version). */
  firmware: string;
}

export interface ForbiddenDevice {
  descriptor: DeviceDescriptor;
  vendorId: number;
  productId: number;
}

export interface Discovery {
  devices: DiscoveredDevice[];
  /** Devices currently in DFU/bootloader mode — never opened. */
  dfu: ForbiddenDevice[];
}

export async function enumerateHid(): Promise<HidInfo[]> {
  const { devicesAsync } = await import('node-hid');
  return devicesAsync();
}

export function discover(list: readonly HidInfo[]): Discovery {
  const devices: DiscoveredDevice[] = [];
  const dfu: ForbiddenDevice[] = [];
  const seen = new Set<string>();
  for (const desc of DESCRIPTORS) {
    for (const m of desc.matches) {
      const candidates = list.filter(
        (h) => h.vendorId === m.vendorId && h.productId === m.productId && h.interface === m.interface && h.path,
      );
      // One physical device can expose several collections on the same interface: prefer the vendor-defined one.
      const byDevice = new Map<string, HidInfo[]>();
      for (const c of candidates) {
        const k = c.serialNumber || c.path!.replace(/&col[0-9a-f]+/i, '').replace(/#\{.*$/, '');
        byDevice.set(k, [...(byDevice.get(k) ?? []), c]);
      }
      for (const group of byDevice.values()) {
        const pick = group.find((g) => (g.usagePage ?? 0) >= 0xff00) ?? group[0]!;
        if (seen.has(pick.path!)) continue;
        seen.add(pick.path!);
        const base = `${desc.aliases[0]}:${m.connection}`;
        const n = devices.filter((d) => d.id === base || d.id.startsWith(base + ':')).length;
        devices.push({
          id: n === 0 ? base : `${base}:${n + 1}`,
          descriptor: desc,
          connection: m.connection,
          path: pick.path!,
          firmware: pick.release.toString(16).padStart(4, '0'),
        });
      }
    }
    for (const f of desc.forbidden) {
      if (list.some((h) => h.vendorId === f.vendorId && h.productId === f.productId)) {
        dfu.push({ descriptor: desc, ...f });
      }
    }
  }
  return { devices, dfu };
}

/** Pick one device: explicit selector (id, model id or alias) or the only compatible one. */
export function selectDevice(
  devices: readonly DiscoveredDevice[],
  selector: string | undefined,
  accept: (d: DiscoveredDevice) => boolean = () => true,
): DiscoveredDevice {
  const compatible = devices.filter(accept);
  let pool = compatible;
  if (selector) {
    const s = selector.toLowerCase();
    const matches = (d: DiscoveredDevice) => d.id === s || d.descriptor.id === s || d.descriptor.aliases.includes(s);
    pool = compatible.filter(matches);
    const present = devices.find(matches);
    if (pool.length === 0 && present) {
      throw new HxError('UNSUPPORTED', `não suportado neste dispositivo (${present.descriptor.name})`, listHint(compatible));
    }
    if (pool.length === 0) {
      throw new HxError('NOT_FOUND', `nenhum dispositivo compatível corresponde a "${selector}"`, listHint(compatible));
    }
  }
  if (pool.length === 0) throw new HxError('NOT_FOUND', 'nenhum dispositivo suportado encontrado');
  if (pool.length > 1) {
    throw new HxError('VALIDATION', 'mais de um dispositivo compatível; escolha um com --device', listHint(pool));
  }
  return pool[0]!;
}

const listHint = (ds: readonly DiscoveredDevice[]) =>
  ds.length ? `disponíveis: ${ds.map((d) => d.id).join(', ')}` : undefined;

export interface OpenOptions {
  dryRun: boolean;
  log?: (line: string) => void;
}

/** Opens the control interface behind the device's allowlist policy. */
export async function openDevice(d: DiscoveredDevice, opts: OpenOptions): Promise<Transport> {
  const inner = opts.dryRun
    ? new DryRunTransport(d.descriptor.responder(), opts.log)
    : await HidTransport.open(d.path);
  return guarded(inner, d.descriptor.policy());
}
