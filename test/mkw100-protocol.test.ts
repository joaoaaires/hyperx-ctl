import { describe, expect, it } from 'vitest';
import * as P from '../src/devices/alloy-mkw100/protocol.js';
import { MKW100_KEYS } from '../src/devices/alloy-mkw100/layout.js';
import { fixture, hex } from './fixtures.js';

const D = 'alloy-mkw100';

describe('MKW100 lighting (6.1)', () => {
  const steps = P.lightingSteps({ effect: 'solid', color: [255, 0, 0], level: 5, speed: 3 });
  it('begins with 0x0A announcing 15 pages and ends with 0x02', () => {
    expect(hex(steps[0]!.data)).toBe(hex(fixture(D, 'solid-ff0000.begin.hex')[0]!));
    expect(steps[0]!.ack).toBe(P.CMD.LIGHTING);
    expect(steps).toHaveLength(17);
    expect(steps.at(-1)!.data[2]).toBe(P.CMD.END);
  });
  it('solid page and control page', () => {
    const [solid, control] = fixture(D, 'solid-ff0000.pages.hex');
    expect(hex(steps[1 + 2]!.data)).toBe(hex(solid!));
    expect(hex(steps[1 + 14]!.data)).toBe(hex(control!));
  });
  it('brightness mapping matches NGENUITY (1..5)', () => {
    expect([0, 19, 20, 50, 79, 80, 100].map(P.brightnessLevel)).toEqual([1, 1, 2, 3, 4, 5, 5]);
  });
  it('wave direction goes to byte 62 of the wave page; control selects mode', () => {
    const s = P.lightingPages({ effect: 'wave', level: 3, speed: 5, direction: 2 });
    expect(s[3]![62]).toBe(2);
    expect(s[14]![1]).toBe(0x05);
  });
  it('per-key colours land on custom pages', () => {
    const esc = MKW100_KEYS.find((k) => k.name === 'Escape')!;
    const s = P.lightingPages({ effect: 'custom', level: 5, speed: 3, perKey: new Map([[esc.led, [1, 2, 3] as const]]) });
    expect([...s[5]!.subarray(5, 9)]).toEqual([0x80, 1, 2, 3]);
    expect(s[14]![1]).toBe(0x80);
  });
});

describe('MKW100 key matrix / macros (6.2/6.3)', () => {
  it('encodes CapsLock → Escape on the right page/offset', () => {
    const m = P.defaultMatrix();
    const caps = MKW100_KEYS.find((k) => k.name === 'Caps')!;
    m[caps.matrix] = [P.KEY_TYPE.KEY, 0, 0x29, 0];
    const steps = P.keyMatrixSteps(m);
    const begin = steps.findIndex((s) => s.data[2] === P.CMD.KEYMATRIX && s.data[1] === 4);
    expect(steps[begin]!.data[9]).toBe(10);
    expect(hex(steps[begin + 1 + 3]!.data)).toBe(hex(fixture(D, 'remap-caps-esc.page3.hex')[0]!));
    expect(steps.at(-1)!.data[2]).toBe(P.CMD.APPLY_KEYMATRIX);
  });
  it('macro blob layout', () => {
    const blob = P.macroBlob([[{ kind: 'key', code: 0x06, pressed: true, delayMs: 50 }, { kind: 'key', code: 0x06, pressed: false, delayMs: 0 }]]);
    const dv = new DataView(blob.buffer);
    expect(dv.getInt32(0, true)).toBe(400);
    expect(dv.getInt32(400, true)).toBe(4);
    expect([...blob.subarray(408, 424)]).toEqual([0, 0, 6, 0xb0, 50, 0, 0, 0x50, 0, 0, 6, 0x30, 100, 0, 0, 0x50]);
  });
  it('rejects too many macros', () => {
    expect(() => P.macroBlob(Array.from({ length: 101 }, () => []))).toThrow(/100/);
  });
  it('the whole step list passes the stateful allowlist', () => {
    const policy = P.createMkw100Policy();
    const all = [
      ...P.lightingSteps({ effect: 'cycle', level: 2, speed: 1 }),
      ...P.keyMatrixSteps(P.defaultMatrix()),
      ...P.macroSteps(P.macroBlob([[{ kind: 'key', code: 4, pressed: true, delayMs: 10 }]])),
    ];
    for (const s of all) expect(policy('feature', s.data)).toBeNull();
  });
  it('layout covers 104 keys + 15 top LEDs', () => {
    expect(MKW100_KEYS).toHaveLength(119);
    expect(new Set(MKW100_KEYS.map((k) => k.matrix)).size).toBe(119);
  });
});
