import { Command, CommanderError, Option } from 'commander';
import { discover, enumerateHid, openDevice, selectDevice, type DiscoveredDevice, type HidInfo } from '../devices/discovery.js';
import { DESCRIPTORS, type Capability } from '../devices/registry.js';
import { EXIT_CODES, HxError, validation } from '../errors.js';
import { parseColor, type RGB } from '../model.js';
import { remapJsonSchema } from '../config/remap-schema.js';
import { getBattery } from '../services/battery.js';
import type { ServiceContext } from '../services/context.js';
import { applyLighting, type LightingRequest } from '../services/lighting.js';
import { getPerformance, setPerformance, SUPPORTED_POLLING } from '../services/performance.js';
import { applyRemap, loadRemapFile, resetDefaults } from '../services/remapping.js';
import { probe } from '../services/status.js';
import { fileStateStore, type StateStore } from '../state.js';
import type { Transport } from '../transport/transport.js';

export interface CliDeps {
  enumerate: () => Promise<HidInfo[]>;
  open: (d: DiscoveredDevice, dryRun: boolean, log: (l: string) => void) => Promise<Transport>;
  state: StateStore;
  stdout: (s: string) => void;
  stderr: (s: string) => void;
}

export const defaultDeps = (): CliDeps => ({
  enumerate: enumerateHid,
  open: (d, dryRun, log) => openDevice(d, { dryRun, log }),
  state: fileStateStore(),
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
});

interface GlobalOpts {
  device?: string;
  json?: boolean;
  dryRun?: boolean;
  timeout: number;
}

const intArg = (name: string) => (v: string) => {
  const n = Number(v);
  if (!Number.isInteger(n)) throw validation(`${name} deve ser um número inteiro: "${v}"`);
  return n;
};
const listArg = (v: string) => v.split(',').map((x) => intArg('DPI')(x.trim()));
const colorArg = (v: string): RGB => {
  try {
    return parseColor(v);
  } catch (e) {
    throw validation((e as Error).message);
  }
};
const colorsArg = (v: string): RGB[] => v.split(/[;\s]+/).filter(Boolean).map(colorArg);

/** Builds and runs the CLI. Returns the process exit code. */
export async function run(argv: readonly string[], deps: CliDeps = defaultDeps()): Promise<number> {
  const program = new Command('hyperx-ctl');
  let exit = 0;
  const out = (opts: GlobalOpts, human: string, data: unknown) =>
    deps.stdout(opts.json ? JSON.stringify(data) + '\n' : human.endsWith('\n') ? human : human + '\n');

  program
    .description('Controle do HyperX Alloy MKW100 e do Pulsefire Haste 2 Wireless sem o NGENUITY')
    .version('0.1.0')
    .option('-d, --device <id>', 'dispositivo (id do `list`, modelo ou apelido: mkw100, haste2)')
    .option('--json', 'saída em JSON (apenas JSON no stdout)')
    .option('--dry-run', 'mostra os relatórios em hexadecimal sem enviar nada')
    .addOption(new Option('--timeout <ms>', 'timeout de resposta do dispositivo').argParser(intArg('timeout')).default(1000))
    .configureOutput({ writeOut: deps.stdout, writeErr: deps.stderr })
    .exitOverride();

  const g = () => program.opts<GlobalOpts>();

  async function context(accept: (d: DiscoveredDevice) => boolean, cap?: Capability): Promise<ServiceContext> {
    const opts = g();
    const { devices } = discover(await deps.enumerate().catch(() => []));
    let device: DiscoveredDevice;
    try {
      device = selectDevice(devices, opts.device, accept);
    } catch (e) {
      if (!(opts.dryRun && e instanceof HxError && e.code === 'NOT_FOUND')) throw e;
      device = virtualDevice(opts.device, accept, cap);
    }
    return {
      device,
      open: () => deps.open(device, !!opts.dryRun || device.path === 'dry-run', (l) => deps.stderr(l + '\n')),
      timeoutMs: opts.timeout,
      dryRun: !!opts.dryRun,
      state: deps.state,
    };
  }

  const has = (cap: Capability) => (d: DiscoveredDevice) => d.descriptor.capabilities.has(cap);
  const mouseWith = (cap: Capability) => (d: DiscoveredDevice) => d.descriptor.kind === 'mouse' && has(cap)(d);

  // ------------------------------------------------------------------ list
  program
    .command('list')
    .description('lista os dispositivos suportados conectados')
    .option('--no-probe', 'não abre os dispositivos para consultar o estado')
    .action(async (o: { probe: boolean }) => {
      const opts = g();
      const { devices, dfu } = discover(await deps.enumerate());
      const rows = [];
      for (const d of devices) {
        const base = { id: d.id, model: d.descriptor.name, connection: d.connection, firmware: d.firmware };
        if (!o.probe) {
          rows.push(base);
          continue;
        }
        const ctx: ServiceContext = {
          device: d,
          open: () => deps.open(d, !!opts.dryRun, () => undefined),
          timeoutMs: opts.timeout,
          dryRun: !!opts.dryRun,
          state: deps.state,
        };
        const p = await probe(ctx);
        rows.push({ ...base, ...(p.firmware ? { firmware: p.firmware } : {}), status: p.status, ...(p.detail ? { detail: p.detail } : {}) });
      }
      const dfuRows = dfu.map((x) => ({ model: x.descriptor.name, productId: x.productId.toString(16).padStart(4, '0'), status: 'dfu' }));
      const human =
        rows.length === 0 && dfuRows.length === 0
          ? 'Nenhum dispositivo suportado encontrado.'
          : [
              ...rows.map((r) => {
                const st = 'status' in r ? `  [${r.status}${'detail' in r && r.detail ? `: ${r.detail}` : ''}]` : '';
                return `${r.id.padEnd(16)} ${r.model}  (${r.connection}, fw ${r.firmware})${st}`;
              }),
              ...dfuRows.map((r) => `${'(dfu)'.padEnd(16)} ${r.model}  PID ${r.productId} em modo de atualização — ignorado`),
            ].join('\n');
      out(opts, human, { devices: rows, dfu: dfuRows });
    });

  // ------------------------------------------------------------------ battery
  program
    .command('battery')
    .description('nível e estado de carga da bateria do mouse')
    .action(async () => {
      const opts = g();
      const b = await getBattery(await context(mouseWith('battery'), 'battery'));
      const state = { discharging: 'descarregando', charging: 'carregando', full: 'carga completa', error: 'erro de carga' }[b.state];
      out(opts, `${b.device}: ${b.level}% (${state})${opts.dryRun ? ' [dry-run: valores sintéticos]' : ''}`, b);
    });

  // ------------------------------------------------------------------ dpi / polling
  const perfOut = (opts: GlobalOpts, v: Awaited<ReturnType<typeof getPerformance>>) =>
    out(
      opts,
      [
        `${v.device}: polling ${v.pollingHz} Hz, estágio ativo ${v.activeStage}`,
        ...v.stages.map((s) => `  ${s.stage === v.activeStage ? '*' : ' '} estágio ${s.stage}: ${s.dpi} DPI  ${s.color}`),
      ].join('\n'),
      v,
    );

  const dpi = program.command('dpi').description('estágios de DPI do mouse');
  dpi
    .command('get')
    .description('lê a configuração atual do mouse')
    .action(async () => perfOut(g(), await getPerformance(await context(mouseWith('performance'), 'performance'))));
  dpi
    .command('set')
    .description('define estágios de DPI, estágio ativo e/ou polling')
    .option('--stages <lista>', 'ex.: 400,800,1600,3200 (50–26000, passo 50, até 5)', listArg)
    .option('--active <n>', 'estágio ativo (1-based)', intArg('estágio'))
    .option('--polling <hz>', `polling rate (${SUPPORTED_POLLING.join(', ')})`, intArg('polling'))
    .option('--save', 'grava também no perfil onboard')
    .option('--profile <n>', 'perfil onboard (padrão 1)', intArg('perfil'))
    .action(async (o: { stages?: number[]; active?: number; polling?: number; save?: boolean; profile?: number }) => {
      if (!o.stages && o.active === undefined && o.polling === undefined) throw validation('informe --stages, --active e/ou --polling');
      const ctx = await context(mouseWith('performance'), 'performance');
      perfOut(g(), await setPerformance(ctx, { stages: o.stages, activeStage: o.active, pollingHz: o.polling, save: o.save, profile: o.profile }));
    });

  const polling = program.command('polling').description('polling rate do mouse');
  polling
    .command('get')
    .action(async () => {
      const v = await getPerformance(await context(mouseWith('performance'), 'performance'));
      out(g(), `${v.device}: ${v.pollingHz} Hz`, { device: v.device, pollingHz: v.pollingHz });
    });
  polling
    .command('set <hz>')
    .option('--save', 'grava também no perfil onboard')
    .option('--profile <n>', 'perfil onboard (padrão 1)', intArg('perfil'))
    .action(async (hz: string, o: { save?: boolean; profile?: number }) => {
      const ctx = await context(mouseWith('performance'), 'performance');
      const v = await setPerformance(ctx, { pollingHz: intArg('polling')(hz), save: o.save, profile: o.profile });
      out(g(), `${v.device}: ${v.pollingHz} Hz`, { device: v.device, pollingHz: v.pollingHz });
    });

  // ------------------------------------------------------------------ lighting
  const lightOut = async (req: LightingRequest) => {
    const r = await applyLighting(await context(has('lighting'), 'lighting'), req);
    out(g(), `${r.device}: iluminação ${r.effect}${r.color ? ` ${r.color}` : ''}${r.brightness !== undefined ? `, brilho ${r.brightness}%` : ''}${r.persisted ? ' (salvo no dispositivo)' : ''}`, r);
  };
  const light = program.command('light').description('iluminação RGB');
  light
    .command('color <cor>')
    .description('cor estática (#RRGGBB ou R,G,B)')
    .option('--brightness <pct>', 'brilho 0–100', intArg('brilho'))
    .option('--save', 'mouse: grava no perfil onboard')
    .option('--profile <n>', 'perfil onboard (padrão 1)', intArg('perfil'))
    .action((c: string, o: { brightness?: number; save?: boolean; profile?: number }) =>
      lightOut({ effect: 'solid', color: colorArg(c), brightness: o.brightness, save: o.save, profile: o.profile }),
    );
  light
    .command('effect <nome>')
    .description('efeito: teclado breathing|cycle|solid|wave|stacking; mouse solid|breathing|cycle')
    .option('--speed <1-5>', 'velocidade (1 lenta – 5 rápida)', intArg('velocidade'))
    .option('--brightness <pct>', 'brilho 0–100', intArg('brilho'))
    .option('--direction <0-3>', 'direção (wave/stacking)', intArg('direção'))
    .option('--color <cor>', 'cor principal', colorArg)
    .option('--colors <lista>', 'cores separadas por ";" (breathing/stacking)', colorsArg)
    .option('--save', 'mouse: grava no perfil onboard')
    .option('--profile <n>', 'perfil onboard (padrão 1)', intArg('perfil'))
    .action((effect: string, o: Omit<LightingRequest, 'effect'>) => lightOut({ ...o, effect }));
  light
    .command('brightness <pct>')
    .description('brilho 0–100')
    .option('--save', 'mouse: grava no perfil onboard')
    .option('--profile <n>', 'perfil onboard (padrão 1)', intArg('perfil'))
    .action((pct: string, o: { save?: boolean; profile?: number }) => lightOut({ brightness: intArg('brilho')(pct), ...o }));

  // ------------------------------------------------------------------ remap / reset
  program
    .command('remap')
    .description('remapeamento de botões e macros do mouse')
    .command('apply <arquivo>')
    .description('aplica um arquivo JSON (ver schemas/remap.schema.json)')
    .option('--allow-left-click', 'confirma alterar o clique esquerdo do mouse')
    .action(async (file: string, o: { allowLeftClick?: boolean }) => {
      const cfg = loadRemapFile(file);
      const r = await applyRemap(await context(has('remap'), 'remap'), cfg, { allowLeftClick: o.allowLeftClick });
      out(g(), `${r.device}: ${r.bindings} atribuição(ões), ${r.macros} macro(s) aplicadas${r.persisted ? ' e salvas' : ''}`, r);
    });

  program
    .command('reset')
    .description('restaura os padrões de fábrica: botões e macros no mouse, iluminação no teclado')
    .option('--factory', 'mouse: reset de fábrica completo (DPI, luz, botões)')
    .option('--profile <n>', 'mouse: perfil onboard que também é limpo (padrão 1)', intArg('perfil'))
    .option('-y, --yes', 'confirma operações destrutivas')
    .action(async (o: { factory?: boolean; profile?: number; yes?: boolean }) => {
      if (o.factory && !o.yes && !g().dryRun) throw validation('o reset de fábrica apaga toda a configuração do mouse; confirme com --yes');
      const r = await resetDefaults(await context(() => true), o);
      out(g(), `${r.device}: padrões restaurados (${r.reset})`, r);
    });

  program
    .command('schema')
    .description('imprime o JSON Schema do arquivo de remapeamento')
    .action(() => deps.stdout(JSON.stringify(remapJsonSchema(), null, 2) + '\n'));

  try {
    await program.parseAsync(['node', 'hyperx-ctl', ...argv]);
  } catch (e) {
    exit = report(e, deps, g());
  }
  return exit;
}

function virtualDevice(selector: string | undefined, accept: (d: DiscoveredDevice) => boolean, _cap?: Capability): DiscoveredDevice {
  const s = selector?.toLowerCase();
  const named = s ? DESCRIPTORS.find((x) => x.id === s || x.aliases.includes(s) || s.startsWith(`${x.aliases[0]}:`)) : undefined;
  for (const descriptor of DESCRIPTORS) {
    for (const m of descriptor.matches) {
      const d: DiscoveredDevice = {
        id: `${descriptor.aliases[0]}:${m.connection}`,
        descriptor,
        connection: m.connection,
        path: 'dry-run',
        firmware: '0000',
      };
      if (!accept(d)) continue;
      if (!s || s === d.id || s === descriptor.id || descriptor.aliases.includes(s)) return d;
    }
  }
  if (named) throw new HxError('UNSUPPORTED', `não suportado neste dispositivo (${named.name})`);
  throw new HxError('NOT_FOUND', `nenhum modelo compatível corresponde a "${selector}"`);
}

const TIMEOUT_HINT = 'se o HyperX NGENUITY (ou o NGenuity2Helper.exe) estiver aberto, feche-o e tente de novo';

function report(e: unknown, deps: CliDeps, opts: Partial<GlobalOpts>): number {
  if (e instanceof CommanderError) {
    if (e.code === 'commander.helpDisplayed' || e.code === 'commander.version' || e.code === 'commander.help') return 0;
    return EXIT_CODES.VALIDATION;
  }
  if (e instanceof HxError) {
    // Hardware (2026-12-08): with NGENUITY running the device still opens, but its helper talks to the
    // device at the same time and commands time out, so the "in use" hint has to come with the timeout.
    const hint = e.hint ?? (e.code === 'TIMEOUT' ? TIMEOUT_HINT : undefined);
    if (opts.json) deps.stderr(JSON.stringify({ error: { code: e.code, message: e.message, hint } }) + '\n');
    else deps.stderr(`erro: ${e.message}${hint ? `\n  dica: ${hint}` : ''}\n`);
    return EXIT_CODES[e.code];
  }
  deps.stderr(`erro inesperado: ${(e as Error)?.stack ?? String(e)}\n`);
  return 1;
}
