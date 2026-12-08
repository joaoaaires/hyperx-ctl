import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Tiny local cache. Only used for the MKW100 lighting, whose firmware takes brightness, speed
 * and colours together in one transaction and cannot be read back.
 */
export interface Mkw100LightingState {
  effect: string;
  color: [number, number, number];
  colors?: [number, number, number][];
  brightness: number;
  speed: number;
  direction: number;
}

export interface State {
  mkw100Lighting?: Mkw100LightingState;
}

export interface StateStore {
  load(): State;
  save(s: State): void;
}

export function fileStateStore(path = defaultStatePath()): StateStore {
  return {
    load() {
      try {
        return JSON.parse(readFileSync(path, 'utf8')) as State;
      } catch {
        return {};
      }
    },
    save(s) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(s, null, 2));
    },
  };
}

export function memoryStateStore(initial: State = {}): StateStore & { state: State } {
  const store = {
    state: initial,
    load: () => store.state,
    save: (s: State) => void (store.state = s),
  };
  return store;
}

function defaultStatePath(): string {
  const base = process.env.APPDATA ?? join(homedir(), '.config');
  return join(base, 'hyperx-ctl', 'state.json');
}
