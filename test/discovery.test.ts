import { describe, expect, it } from 'vitest';
import { discover, selectDevice, type HidInfo } from '../src/devices/discovery.js';

const hid = (vid: number, pid: number, iface: number, path: string, extra: Partial<HidInfo> = {}): HidInfo => ({
  vendorId: vid, productId: pid, interface: iface, path, release: 0x4104, ...extra,
});

describe('discover', () => {
  it('finds keyboard and dongle mouse, ignoring input interfaces', () => {
    const { devices } = discover([
      hid(0x03f0, 0x0b8f, 0, 'kb0'),
      hid(0x03f0, 0x0b8f, 1, 'kb1'),
      hid(0x03f0, 0x0f98, 0, 'm0'),
      hid(0x03f0, 0x0f98, 2, 'm2'),
    ]);
    expect(devices.map((d) => [d.id, d.path, d.connection])).toEqual([
      ['mkw100:wired', 'kb0', 'wired'],
      ['haste2:dongle', 'm2', 'dongle'],
    ]);
    expect(devices[1]!.firmware).toBe('4104');
  });
  it('reports the mouse on cable as wired', () => {
    const { devices } = discover([hid(0x03f0, 0x0d97, 2, 'c2')]);
    expect(devices[0]).toMatchObject({ id: 'haste2:wired', connection: 'wired' });
  });
  it('prefers the vendor-defined collection of an interface', () => {
    const { devices } = discover([
      hid(0x03f0, 0x0f98, 2, 'X&MI_02&Col01#a', { usagePage: 0x01 }),
      hid(0x03f0, 0x0f98, 2, 'X&MI_02&Col02#a', { usagePage: 0xff00 }),
    ]);
    expect(devices).toHaveLength(1);
    expect(devices[0]!.path).toBe('X&MI_02&Col02#a');
  });
  it('lists DFU devices separately and never as usable', () => {
    const r = discover([hid(0x03f0, 0x0c8f, 0, 'dfu'), hid(0x03f0, 0x0e97, 1, 'dfu2')]);
    expect(r.devices).toHaveLength(0);
    expect(r.dfu.map((d) => d.descriptor.id)).toEqual(['alloy-mkw100', 'pulsefire-haste2-wireless']);
  });
  it('returns nothing (no error) when no supported device is present', () => {
    expect(discover([hid(0x046d, 0xc077, 0, 'logi')]).devices).toEqual([]);
  });
});

describe('selectDevice', () => {
  const { devices } = discover([hid(0x03f0, 0x0d97, 2, 'a'), hid(0x03f0, 0x0f98, 2, 'b'), hid(0x03f0, 0x0b8f, 0, 'k')]);
  const mice = (d: (typeof devices)[number]) => d.descriptor.kind === 'mouse';
  it('requires an explicit choice when several are compatible', () => {
    expect(() => selectDevice(devices, undefined, mice)).toThrow(/mais de um/);
  });
  it('accepts ids and aliases', () => {
    expect(selectDevice(devices, 'haste2:dongle', mice).path).toBe('b');
    expect(selectDevice(devices, 'mkw100').path).toBe('k');
  });
  it('auto-selects the only compatible device', () => {
    expect(selectDevice(devices, undefined, (d) => d.descriptor.kind === 'keyboard').path).toBe('k');
  });
});
