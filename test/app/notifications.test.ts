import { describe, expect, it } from 'vitest';
import { BatteryAlert, Notifier, type Note } from '../../src/app/main/notifications.js';
import { initialSnapshot } from '../../src/services/snapshot.js';
import type { DeviceSnapshot } from '../../src/services/snapshot-types.js';
import { keyboard, mouse } from '../helpers.js';

describe('BatteryAlert (hysteresis)', () => {
  it('fires once at ≤ 15 % until the level rises above 15 % or charging starts', () => {
    const a = new BatteryAlert();
    const seq: [number, 'discharging' | 'charging'][] = [
      [40, 'discharging'],
      [15, 'discharging'], // fires
      [14, 'discharging'],
      [15, 'discharging'],
      [16, 'discharging'], // re-armed
      [12, 'discharging'], // fires
      [12, 'charging'], // re-armed
      [12, 'discharging'], // fires
    ];
    expect(seq.map(([level, state]) => a.check('m', { level, state }))).toEqual([false, true, false, false, false, true, false, true]);
  });
  it('is per device', () => {
    const a = new BatteryAlert();
    expect(a.check('a', { level: 5, state: 'discharging' })).toBe(true);
    expect(a.check('b', { level: 5, state: 'discharging' })).toBe(true);
  });
});

describe('Notifier', () => {
  const mouseSnap = (extra: Partial<DeviceSnapshot>): DeviceSnapshot => ({ ...initialSnapshot(mouse()), status: 'ok', ...extra });

  it('connection, disconnection and low battery; silent until enabled', () => {
    const notes: Note[] = [];
    const n = new Notifier((x) => notes.push(x));
    n.handle({ type: 'attached', snapshot: initialSnapshot(keyboard()) });
    expect(notes).toEqual([]);
    n.enabled = true;
    n.handle({ type: 'attached', snapshot: initialSnapshot(keyboard()) });
    n.handle({ type: 'detached', id: 'haste2:dongle', model: 'HyperX Pulsefire Haste 2 Wireless', kind: 'mouse' });
    n.handle({ type: 'updated', snapshot: mouseSnap({ battery: { level: 10, state: 'discharging' } }) });
    n.handle({ type: 'updated', snapshot: mouseSnap({ battery: { level: 9, state: 'discharging' } }) });
    n.handle({ type: 'availability', snapshot: mouseSnap({}), available: false });
    expect(notes.map((x) => x.title)).toEqual([
      'HyperX Alloy MKW100 conectado',
      'HyperX Pulsefire Haste 2 Wireless desconectado',
      'Bateria do mouse fraca',
    ]);
    expect(notes[0]!.body).toBe('Teclado pelo cabo');
  });

  it('stale battery values (mouse asleep) do not alert', () => {
    const notes: Note[] = [];
    const n = new Notifier((x) => notes.push(x));
    n.enabled = true;
    n.handle({ type: 'updated', snapshot: mouseSnap({ status: 'mouse-unavailable', stale: true, battery: { level: 5, state: 'discharging' } }) });
    expect(notes).toEqual([]);
  });
});
