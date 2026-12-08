import { RSP, buildGetDeviceInfo, parseDeviceInfo } from '../devices/pulsefire-haste2-wireless/protocol.js';
import { HxError } from '../errors.js';
import { ensureMouseOnline, mkw100, universal, withTransport, type ServiceContext } from './context.js';

export type DeviceStatus = 'ok' | 'mouse-unavailable' | 'in-use' | 'no-response';

export interface ProbeResult {
  status: DeviceStatus;
  firmware?: string;
  detail?: string;
}

/** Opens the device read-only-ish (queries only) to report its state for `list`. */
export async function probe(ctx: ServiceContext): Promise<ProbeResult> {
  try {
    return await withTransport(ctx, async (t) => {
      if (ctx.device.descriptor.kind === 'keyboard') {
        const info = await mkw100(ctx, t).deviceInfo();
        return { status: 'ok', detail: `layout ${info.layout}, país ${info.countryCode}` } satisfies ProbeResult;
      }
      const s = universal(ctx, t);
      await ensureMouseOnline(ctx, s);
      const info = parseDeviceInfo(await s.query(buildGetDeviceInfo(), RSP.DEVICE, 1));
      return { status: 'ok', firmware: info.firmware } satisfies ProbeResult;
    });
  } catch (e) {
    if (!(e instanceof HxError)) throw e;
    if (e.code === 'UNAVAILABLE') return { status: 'mouse-unavailable', detail: e.message };
    if (e.code === 'IN_USE') return { status: 'in-use', detail: e.hint ?? e.message };
    return { status: 'no-response', detail: e.message };
  }
}
