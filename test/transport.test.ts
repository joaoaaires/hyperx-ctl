import { describe, expect, it } from 'vitest';
import { guarded } from '../src/transport/transport.js';
import { MockTransport, DryRunTransport } from '../src/transport/test-transports.js';
import { universalPolicy, req, buildGetBattery } from '../src/devices/pulsefire-haste2-wireless/protocol.js';
import { universalResponder } from '../src/devices/pulsefire-haste2-wireless/session.js';
import { createMkw100Policy, command, blank, lightingSteps } from '../src/devices/alloy-mkw100/protocol.js';
import { mkw100Responder } from '../src/devices/alloy-mkw100/session.js';

describe('allowlist (Universal)', () => {
  const t = () => {
    const inner = new MockTransport(universalResponder());
    return { inner, g: guarded(inner, universalPolicy) };
  };
  it('lets allowed requests through', async () => {
    const { inner, g } = t();
    await g.write(buildGetBattery());
    expect(inner.writes).toHaveLength(1);
  });
  it.each([
    ['bootloader 0xF0', req(0xf0, 1)],
    ['RF settings 0x54', req(0x54, 1)],
    ['3-in-1 dongle 0x70', req(0x70, 1)],
    ['child-device bits', req(0x50, 2 | 0x40)],
  ])('refuses %s without touching the device', async (_n, buf) => {
    const { inner, g } = t();
    await expect(g.write(buf)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(inner.writes).toHaveLength(0);
  });
  it('refuses feature reports', async () => {
    const { g } = t();
    await expect(g.sendFeature(new Uint8Array(64))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('allowlist (MKW100, stateful)', () => {
  it('allows exactly the announced number of data pages', async () => {
    const inner = new MockTransport(mkw100Responder());
    const g = guarded(inner, createMkw100Policy());
    for (const s of lightingSteps({ effect: 'solid', color: [1, 2, 3], level: 5, speed: 3 })) await g.sendFeature(s.data);
    await expect(g.sendFeature(blank())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('refuses unknown command bytes and non-zero report IDs', async () => {
    const g = guarded(new MockTransport(mkw100Responder()), createMkw100Policy());
    await expect(g.sendFeature(command(0x77))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const bad = command(0x02);
    bad[0] = 5;
    await expect(g.sendFeature(bad)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('DryRunTransport', () => {
  it('prints hex for writes and returns synthetic ACKs', async () => {
    const lines: string[] = [];
    const t = new DryRunTransport(universalResponder(), (l) => lines.push(l));
    await t.write(buildGetBattery());
    expect(lines[0]).toMatch(/^\[dry-run\] OUT\s+50 02 00/);
    expect((await t.read(10))?.[0]).toBe(0xff);
  });
});
