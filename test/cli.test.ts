import { describe, expect, it } from 'vitest';
import { run, type CliDeps } from '../src/cli/app.js';
import type { HidInfo } from '../src/devices/discovery.js';
import { HxError } from '../src/errors.js';
import { MockTransport } from '../src/transport/test-transports.js';
import { guarded } from '../src/transport/transport.js';
import { universalResponder, ackFor } from '../src/devices/pulsefire-haste2-wireless/session.js';
import * as U from '../src/devices/pulsefire-haste2-wireless/protocol.js';
import { memoryStateStore } from '../src/state.js';

const KB: HidInfo = { vendorId: 0x03f0, productId: 0x0b8f, interface: 0, path: 'kb', release: 0x0105 };
const DONGLE: HidInfo = { vendorId: 0x03f0, productId: 0x0f98, interface: 2, path: 'dg', release: 0x4104 };
const WIRED: HidInfo = { vendorId: 0x03f0, productId: 0x0d97, interface: 2, path: 'wd', release: 0x1109 };

function harness(list: HidInfo[], opts: { responder?: ReturnType<typeof universalResponder>; inUse?: boolean } = {}) {
  let stdout = '';
  let stderr = '';
  const transports: MockTransport[] = [];
  const deps: CliDeps = {
    enumerate: async () => list,
    open: async (d, dryRun) => {
      if (opts.inUse && !dryRun) throw new HxError('IN_USE', 'acesso negado', 'feche o HyperX NGENUITY');
      const t = new MockTransport(d.descriptor.kind === 'mouse' && opts.responder ? opts.responder : d.descriptor.responder());
      transports.push(t);
      return guarded(t, d.descriptor.policy());
    },
    state: memoryStateStore(),
    stdout: (s) => void (stdout += s),
    stderr: (s) => void (stderr += s),
  };
  return {
    run: (...argv: string[]) => run(argv, deps),
    get stdout() { return stdout; },
    get stderr() { return stderr; },
    transports,
  };
}

const battery = (level: number, state: number) =>
  universalResponder({ '50:2': (r) => { const b = U.req(U.RSP.BATTERY, 2); b[2] = level; b[3] = state; return [ackFor(r), b]; } });

describe('cli', () => {
  it('--help lists every command', async () => {
    const h = harness([]);
    expect(await h.run('--help')).toBe(0);
    expect(h.stdout).toMatchSnapshot();
  });

  it('list: empty is not an error', async () => {
    const h = harness([]);
    expect(await h.run('list')).toBe(0);
    expect(h.stdout).toContain('Nenhum dispositivo suportado');
  });

  it('list --json is pure JSON with model, connection and status', async () => {
    const h = harness([KB, DONGLE]);
    expect(await h.run('--json', 'list')).toBe(0);
    const data = JSON.parse(h.stdout);
    expect(data.devices.map((d: { id: string; connection: string; status: string }) => [d.id, d.connection, d.status])).toEqual([
      ['mkw100:wired', 'wired', 'ok'],
      ['haste2:dongle', 'dongle', 'ok'],
    ]);
  });

  it('battery --json prints only the JSON object', async () => {
    const h = harness([DONGLE], { responder: battery(64, 0) });
    expect(await h.run('--json', 'battery')).toBe(0);
    expect(JSON.parse(h.stdout)).toEqual({ device: 'haste2:dongle', connection: 'dongle', level: 64, state: 'discharging' });
    expect(h.stdout.trim().split('\n')).toHaveLength(1);
  });

  it('auto-selects the only mouse even with a keyboard present', async () => {
    const h = harness([KB, DONGLE], { responder: battery(10, 1) });
    expect(await h.run('battery')).toBe(0);
    expect(h.stdout).toContain('10% (carregando)');
  });

  it('requires --device when two mice are connected', async () => {
    const h = harness([DONGLE, WIRED]);
    expect(await h.run('battery')).toBe(2);
    expect(h.stderr).toMatch(/haste2:dongle, haste2:wired/);
    expect(h.transports).toHaveLength(0);
  });

  it('exit codes: not found 3, in use 4, validation 2, unsupported 6, unavailable 7', async () => {
    expect(await harness([]).run('battery')).toBe(3);
    const busy = harness([DONGLE], { inUse: true });
    expect(await busy.run('battery')).toBe(4);
    expect(busy.stderr).toContain('feche o HyperX NGENUITY');
    expect(await harness([KB]).run('light', 'brightness', '150')).toBe(2);
    expect(await harness([KB]).run('-d', 'mkw100', 'reset', '--factory', '--yes')).toBe(6);
    const asleep = harness([DONGLE], { responder: universalResponder({ '52:1': (r) => [ackFor(r), U.req(U.RSP.CONNECTION, 1)] }) });
    expect(await asleep.run('battery')).toBe(7);
  });

  it('timeout suggests closing NGENUITY (its helper makes commands time out instead of failing to open)', async () => {
    const silent = { onWrite: () => [], onGetFeature: () => new Uint8Array() } as unknown as ReturnType<typeof universalResponder>;
    const h = harness([WIRED], { responder: silent });
    expect(await h.run('--timeout', '30', 'light', 'color', '#ff0000')).toBe(5);
    expect(h.stderr).toContain('dica: se o HyperX NGENUITY');
    const j = harness([WIRED], { responder: silent });
    expect(await j.run('--json', '--timeout', '30', 'light', 'color', '#ff0000')).toBe(5);
    expect(JSON.parse(j.stderr).error).toMatchObject({ code: 'TIMEOUT', hint: expect.stringContaining('NGenuity2Helper') });
  });

  it('errors go to stderr, JSON errors are machine readable', async () => {
    const h = harness([KB]);
    expect(await h.run('--json', 'light', 'effect', 'rainbow')).toBe(2);
    expect(h.stdout).toBe('');
    expect(JSON.parse(h.stderr).error).toMatchObject({ code: 'VALIDATION', hint: expect.stringContaining('wave') });
  });

  it('--dry-run works without hardware and never opens a real device', async () => {
    const h = harness([], { inUse: true });
    expect(await h.run('--dry-run', '-d', 'haste2:wired', 'dpi', 'set', '--stages', '800,1600', '--active', '1', '--polling', '500')).toBe(0);
    expect(h.stdout).toContain('polling 500 Hz');
  });

  it('factory reset needs --yes', async () => {
    const h = harness([WIRED]);
    expect(await h.run('reset', '--factory')).toBe(2);
    expect(h.transports).toHaveLength(0);
    expect(await h.run('reset', '--factory', '--yes')).toBe(0);
  });

  it('remap apply with an invalid file sends nothing', async () => {
    const h = harness([WIRED]);
    expect(await h.run('remap', 'apply', 'does-not-exist.json')).toBe(2);
    expect(h.transports).toHaveLength(0);
  });

  it('remap on the MKW100 is unsupported (exit 6) and sends nothing', async () => {
    const h = harness([KB, WIRED]);
    expect(await h.run('-d', 'mkw100', 'remap', 'apply', 'examples/haste2-remap.json')).toBe(6);
    expect(h.stderr).toContain('não suportado neste dispositivo');
    expect(h.transports).toHaveLength(0);
    const dry = harness([]);
    expect(await dry.run('--dry-run', '-d', 'mkw100', 'remap', 'apply', 'examples/haste2-remap.json')).toBe(6);
  });

  it('schema prints a JSON Schema', async () => {
    const h = harness([]);
    expect(await h.run('schema')).toBe(0);
    expect(JSON.parse(h.stdout).$schema).toMatch(/json-schema/);
  });
});
