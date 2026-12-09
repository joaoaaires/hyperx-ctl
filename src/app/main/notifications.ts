import { CONNECTION_LABEL, type BatteryState } from '../../services/snapshot-types.js';
import type { MonitorEvent } from './monitor.js';

export const LOW_BATTERY = 15;

/**
 * Low battery alert with hysteresis: fires once when a reading is ≤ 15 % and not charging, and
 * re-arms only after the level goes back above 15 % or the mouse starts charging.
 */
export class BatteryAlert {
  private readonly fired = new Map<string, boolean>();

  check(id: string, b: BatteryState): boolean {
    const charging = b.state === 'charging' || b.state === 'full';
    if (charging || b.level > LOW_BATTERY) {
      this.fired.set(id, false);
      return false;
    }
    if (this.fired.get(id)) return false;
    this.fired.set(id, true);
    return true;
  }
}

export interface Note {
  title: string;
  body: string;
}

/** Turns monitor events into Windows notifications (connection, disconnection, low battery). */
export class Notifier {
  /** Off until the first enumeration, so starting the app does not announce every device. */
  enabled = false;
  private readonly battery = new BatteryAlert();

  constructor(private readonly show: (n: Note) => void) {}

  handle(e: MonitorEvent): void {
    const n = this.noteFor(e);
    if (n && this.enabled) this.show(n);
  }

  private noteFor(e: MonitorEvent): Note | null {
    switch (e.type) {
      case 'attached': {
        const s = e.snapshot;
        return { title: `${s.model} conectado`, body: `${s.kind === 'keyboard' ? 'Teclado' : 'Mouse'} pelo ${CONNECTION_LABEL[s.connection]}` };
      }
      case 'detached':
        return { title: `${e.model} desconectado`, body: e.kind === 'keyboard' ? 'O teclado foi desconectado' : 'O mouse foi desconectado' };
      case 'updated': {
        const s = e.snapshot;
        // stale values were read earlier and already checked
        if (!s.battery || s.stale || !this.battery.check(s.id, s.battery)) return null;
        return { title: 'Bateria do mouse fraca', body: `${s.model}: ${s.battery.level}% — conecte o cabo para carregar` };
      }
      case 'availability':
        return null; // the mouse sleeps often; the window and the tray show it
    }
  }
}
