import {
  DPI_MAX,
  DPI_MIN,
  DPI_STEP,
  MAX_DPI_STAGES,
  POLLING_CODES,
  RSP,
  buildGetDpi,
  buildSetDpi,
  parseDpi,
  profileMask,
  type DpiConfig,
} from '../devices/pulsefire-haste2-wireless/protocol.js';
import type { UniversalSession } from '../devices/pulsefire-haste2-wireless/session.js';
import { HxError, validation } from '../errors.js';
import { DEFAULT_PALETTE, colorHex } from '../model.js';
import { ensureMouseOnline, requireCapability, universal, withTransport, type ServiceContext } from './context.js';

export const SUPPORTED_POLLING = Object.keys(POLLING_CODES).map(Number).sort((a, b) => a - b);

export interface PerformanceView {
  device: string;
  pollingHz: number;
  /** 1-based, as shown to users */
  activeStage: number;
  stages: { stage: number; dpi: number; color: string }[];
}

const view = (device: string, c: DpiConfig): PerformanceView => ({
  device,
  pollingHz: c.pollingHz,
  activeStage: c.active + 1,
  stages: c.stages.map((s, i) => ({ stage: i + 1, dpi: s.dpi, color: colorHex(s.color) })),
});

/** Reads the configuration from the mouse itself (never from a local cache). */
async function readConfig(s: UniversalSession): Promise<DpiConfig> {
  let rsp: Uint8Array;
  try {
    rsp = await s.query(buildGetDpi(), RSP.DPI, 2);
  } catch (e) {
    if (e instanceof HxError && e.code === 'TIMEOUT') throw unreadable();
    throw e;
  }
  const cfg = parseDpi(rsp);
  if (!cfg) throw unreadable();
  return cfg;
}

const unreadable = () =>
  new HxError(
    'UNSUPPORTED',
    'o mouse não devolveu a configuração de DPI num formato reconhecido (leitura ainda não confirmada por captura USB)',
    'informe todos os valores: --stages, --active e --polling',
  );

export async function getPerformance(ctx: ServiceContext): Promise<PerformanceView> {
  requireCapability(ctx, 'performance', 'DPI/polling');
  return withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    await ensureMouseOnline(ctx, s);
    return view(ctx.device.id, await readConfig(s));
  });
}

export interface PerformanceRequest {
  stages?: number[];
  /** 1-based */
  activeStage?: number;
  pollingHz?: number;
  save?: boolean;
  profile?: number;
}

export function validatePerformance(r: PerformanceRequest): void {
  if (r.stages) {
    if (r.stages.length < 1 || r.stages.length > MAX_DPI_STAGES) {
      throw validation(`use de 1 a ${MAX_DPI_STAGES} estágios de DPI`);
    }
    for (const d of r.stages) {
      if (!Number.isInteger(d) || d < DPI_MIN || d > DPI_MAX || d % DPI_STEP !== 0) {
        throw validation(`DPI inválido: ${d}`, `faixa ${DPI_MIN}–${DPI_MAX}, em passos de ${DPI_STEP}`);
      }
    }
  }
  if (r.pollingHz !== undefined && !SUPPORTED_POLLING.includes(r.pollingHz)) {
    throw validation(`polling rate não suportada: ${r.pollingHz} Hz`, `valores válidos: ${SUPPORTED_POLLING.join(', ')} Hz`);
  }
  if (r.activeStage !== undefined) {
    const n = r.stages?.length ?? MAX_DPI_STAGES;
    if (!Number.isInteger(r.activeStage) || r.activeStage < 1 || r.activeStage > n) {
      throw validation(`estágio ativo inválido: ${r.activeStage} (1–${n})`);
    }
  }
}

export async function setPerformance(ctx: ServiceContext, r: PerformanceRequest): Promise<PerformanceView> {
  requireCapability(ctx, 'performance', 'DPI/polling');
  validatePerformance(r);
  const complete = r.stages && r.activeStage !== undefined && r.pollingHz !== undefined;
  return withTransport(ctx, async (t) => {
    const s = universal(ctx, t);
    await ensureMouseOnline(ctx, s);
    // Always read when possible so the stage indicator colours are kept; a full request still
    // works if the read fails.
    const current = complete ? await readConfig(s).catch(() => undefined) : await readConfig(s);
    const stages = r.stages
      ? r.stages.map((dpi, i) => ({ dpi, color: current?.stages[i]?.color ?? DEFAULT_PALETTE[i % DEFAULT_PALETTE.length]! }))
      : current!.stages;
    const active = r.activeStage !== undefined ? r.activeStage - 1 : Math.min(current!.active, stages.length - 1);
    if (active >= stages.length) throw validation(`estágio ativo ${active + 1} > ${stages.length} estágios`);
    const cfg: DpiConfig = { pollingHz: r.pollingHz ?? current!.pollingHz, active, stages };
    if (r.save) await s.send(buildSetDpi(cfg, profileMask([r.profile ?? 1])));
    await s.send(buildSetDpi(cfg, 0));
    return view(ctx.device.id, cfg);
  });
}
