import { describe, expect, it } from 'vitest';
import * as P from '../src/devices/pulsefire-haste2-wireless/protocol.js';
import { effectFrames } from '../src/devices/pulsefire-haste2-wireless/effects.js';
import { fixture, hex, hexAll } from './fixtures.js';

const D = 'pulsefire-haste2-wireless';

describe('Haste 2 Wireless — status & battery (5.1)', () => {
  it('encodes GET_BATTERY like NGENUITY', () => {
    expect(hex(P.buildGetBattery())).toBe(hex(fixture(D, 'get-battery.hex')[0]!));
  });
  it('decodes level and charge state', () => {
    const r = P.req(P.RSP.BATTERY, 2);
    r[2] = 87;
    for (const [code, state] of [[0, 'discharging'], [1, 'charging'], [2, 'full'], [9, 'error']] as const) {
      r[3] = code;
      expect(P.parseBattery(r)).toEqual({ level: 87, state });
    }
  });
  it('decodes connection (byte 2 == 0 → disconnected)', () => {
    const r = P.req(P.RSP.CONNECTION, 1);
    expect(P.parseConnection(r).connected).toBe(false);
    r[2] = 1;
    expect(P.parseConnection(r).connected).toBe(true);
  });
  it('decodes device info', () => {
    const r = P.req(P.RSP.DEVICE, 1);
    r.set([0xf0, 0x03], 35);
    r.set([0x98, 0x0f], 41);
    r.set([0x05, 0x41], 43);
    r[53] = 0x82;
    r[54] = 1;
    expect(P.parseDeviceInfo(r)).toMatchObject({ vendorId: 0x03f0, productId: 0x0f98, firmware: '4105', wireless: true, leds: 1 });
  });
  it('parses ACKs', () => {
    const a = P.req(0xff, 1);
    a[14] = 0x32; a[15] = 1; a[16] = 1;
    expect(P.parseAck(a)).toEqual({ reportId: 0x32, subId: 1, ok: false });
    expect(P.parseAck(P.req(0x51, 2))).toBeNull();
  });
});

describe('Haste 2 Wireless — DPI & polling (5.2)', () => {
  const cfg: P.DpiConfig = {
    pollingHz: 1000,
    active: 1,
    stages: [
      { dpi: 400, color: [255, 0, 0] },
      { dpi: 800, color: [255, 255, 0] },
      { dpi: 1600, color: [0, 255, 0] },
      { dpi: 3200, color: [0, 0, 255] },
    ],
  };
  it('encodes SET_DPI like NGENUITY', () => {
    expect(hex(P.buildSetDpi(cfg, 0))).toBe(hex(fixture(D, 'set-dpi.hex')[0]!));
  });
  it('round-trips through the GET (0x33/2) layout', () => {
    expect(P.parseDpi(P.buildDpiReport(cfg))).toEqual(cfg);
  });
  it('decodes the answer captured from hardware (factory stages, 4 of 5 enabled)', () => {
    expect(P.parseDpi(fixture(D, 'get-dpi-response.hex')[0]!)).toEqual({
      pollingHz: 1000,
      active: 3,
      stages: [
        { dpi: 200, color: [255, 0, 0] },
        { dpi: 400, color: [0, 0, 255] },
        { dpi: 800, color: [255, 255, 0] },
        { dpi: 1600, color: [0, 255, 0] },
      ],
    });
  });
  it('GET answer is the SET payload without the profile mask (hardware read-back)', () => {
    const set = P.buildSetDpi(cfg, 0);
    const get = P.buildDpiReport(cfg);
    expect(hex(get.subarray(2, 30))).toBe(hex(set.subarray(4, 32)));
  });
  it('rejects reports that are not a DPI block', () => {
    expect(P.parseDpi(P.req(P.RSP.DPI, 2))).toBeNull();
  });
  it('maps polling rates', () => {
    expect(P.POLLING_CODES).toEqual({ 125: 0x40, 250: 0x20, 500: 0x10, 1000: 0x08 });
    expect(() => P.buildSetDpi({ ...cfg, pollingHz: 2000 }, 0)).toThrow();
  });
  it('profile mask: [] live, [1] → 1, [9] → 0x100', () => {
    expect(P.profileMask([])).toBe(0);
    expect(P.profileMask([1])).toBe(1);
    expect(P.profileMask([1, 2, 3, 4])).toBe(0x0f);
    expect(P.profileMask([9])).toBe(0x100);
  });
});

describe('Haste 2 Wireless — lighting (5.3)', () => {
  it('direct colour', () => expect(hex(P.buildDirectLight([0, 255, 0]))).toBe(hex(fixture(D, 'direct-00ff00.hex')[0]!)));
  it('brightness', () => expect(hex(P.buildSetBrightness(50, 0))).toBe(hex(fixture(D, 'brightness-50.hex')[0]!)));
  it('onboard frames', () => {
    expect(hexAll(P.buildFrameUpload([[255, 0, 0]], P.profileMask([1]), 50))).toEqual(hexAll(fixture(D, 'frames-solid-red-p1.hex')));
  });
  it('generated effects stay within 120 frames', () => {
    for (const s of [1, 2, 3, 4, 5]) {
      expect(effectFrames('breathing', [255, 0, 0], s).length).toBeLessThanOrEqual(P.MAX_FRAMES);
      expect(effectFrames('cycle', [0, 0, 0], s).length).toBeLessThanOrEqual(P.MAX_FRAMES);
    }
    expect(effectFrames('solid', [1, 2, 3], 3)).toEqual([[1, 2, 3]]);
  });
});

describe('Haste 2 Wireless — buttons & macros (5.4/5.5)', () => {
  it('key assignment', () => {
    const e: P.KeyEntry = [P.FN.KEYBOARD, P.BUTTONS.back, 0x68, 0];
    expect(hexAll(P.buildKeyAssign([e], 0))).toEqual(hexAll(fixture(D, 'remap-back-f13.hex')));
  });
  it('paginates 15 entries per page', () => {
    const entries = Array.from({ length: 16 }, () => [P.FN.DEFAULT, 1, 0, 0] as const);
    const bufs = P.buildKeyAssign(entries, 0);
    expect(bufs.map((b) => `${b[0]}:${b[1]}`)).toEqual(['32:5', '32:1', '32:2', '32:2']);
  });
  it('macro', () => {
    const k = (code: number, pressed: boolean) => ({ code, trigger: P.TRIGGER.KEYBOARD, pressed, delayMs: 30 });
    const g: P.MacroGroup = { source: P.BUTTONS.forward, play: P.PLAY.ONCE, repeat: 1, actions: [k(0xe0, true), k(0x06, true), k(0x06, false), k(0xe0, false)] };
    expect(hexAll(P.buildMacroAssign([g], 0))).toEqual(hexAll(fixture(D, 'macro-ctrl-c.hex')));
  });
  it('reset and onboard save use the profile mask', () => {
    expect(hex(P.buildKeyAssignReset(1, true)).slice(0, 10)).toBe('2005010001');
    expect(hex(P.buildMacroReset(1, true)).slice(0, 10)).toBe('2207010001');
  });
});
