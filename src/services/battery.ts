import { RSP, buildGetBattery, parseBattery, type ChargeState } from '../devices/pulsefire-haste2-wireless/protocol.js';
import { HxError } from '../errors.js';
import { ensureMouseOnline, requireCapability, universal, withTransport, type ServiceContext } from './context.js';

export interface BatteryView {
  device: string;
  connection: string;
  level: number;
  state: ChargeState;
}

export async function getBattery(ctx: ServiceContext): Promise<BatteryView> {
  requireCapability(ctx, 'battery', 'bateria');
  return withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    try {
      await ensureMouseOnline(ctx, s);
    } catch (e) {
      if (e instanceof HxError && e.code === 'UNAVAILABLE') {
        throw new HxError('UNAVAILABLE', 'bateria indisponível: mouse inativo', e.hint);
      }
      throw e;
    }
    let rsp: Uint8Array;
    try {
      rsp = await s.query(buildGetBattery(), RSP.BATTERY, 2);
    } catch (e) {
      if (e instanceof HxError && e.code === 'TIMEOUT') {
        throw new HxError('UNAVAILABLE', 'bateria indisponível: mouse inativo', 'se o cabo estiver conectado use --device haste2:wired; senão mexa o mouse para acordá-lo e tente de novo');
      }
      throw e;
    }
    const b = parseBattery(rsp);
    if (b.level > 100) throw new HxError('BAD_RESPONSE', `nível de bateria fora da faixa: ${b.level}`);
    return { device: ctx.device.id, connection: ctx.device.connection, ...b };
  });
}
