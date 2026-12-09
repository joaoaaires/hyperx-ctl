/**
 * Contract between the main process and the renderer. Types only (plus channel names): the
 * renderer never sees Node, node-hid or the services.
 */
import type { DeviceSnapshot } from '../../services/snapshot-types.js';

export type { DeviceSnapshot } from '../../services/snapshot-types.js';

export type IpcErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'IN_USE'
  | 'TIMEOUT'
  | 'BAD_RESPONSE'
  | 'UNSUPPORTED'
  | 'UNAVAILABLE'
  | 'FORBIDDEN'
  | 'INTERNAL';

/** Same shape as the CLI's `--json` errors. */
export interface IpcError {
  code: IpcErrorCode;
  message: string;
  hint?: string;
}

/** Errors are returned, not thrown: Electron drops custom fields of errors crossing IPC. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: IpcError };

export interface LightingInput {
  effect?: string;
  /** #RRGGBB */
  color?: string;
  /** 0–100 */
  brightness?: number;
  /** keyboard, 1–5 */
  speed?: number;
  /** keyboard wave/stacking, 0–3 */
  direction?: number;
  /** mouse: also write to the onboard profile */
  save?: boolean;
}

export interface PerformanceInput {
  stages: number[];
  /** 1-based */
  activeStage: number;
  pollingHz: number;
  save: boolean;
}

export type MacroStepInput = { tap: string } | { down: string } | { up: string } | { delay: number };

export interface MacroInput {
  play?: 'once' | 'times' | 'toggle' | 'hold';
  repeat?: number;
  defaultDelayMs?: number;
  steps: MacroStepInput[];
}

export type ActionInput =
  | { type: 'default' }
  | { type: 'disabled' }
  | { type: 'key'; key: string }
  | { type: 'mouse'; button: 'left' | 'right' | 'middle' | 'back' | 'forward'; double?: boolean }
  | { type: 'scroll'; direction: 'up' | 'down' }
  | { type: 'media'; media: string }
  | { type: 'dpi'; fn: 'cycle-up' | 'cycle-down' | 'up' | 'down' | 'clutch' }
  | { type: 'macro'; macro: string };

/** Same format as the CLI's remap JSON file (schemas/remap.schema.json). */
export interface RemapFileInput {
  save?: boolean;
  profile?: number;
  bindings: Record<string, ActionInput>;
  macros?: Record<string, MacroInput>;
}

export interface RemapInput {
  file: RemapFileInput;
  /** Explicit confirmation to change the left button. */
  allowLeftClick: boolean;
}

export type ResetKind = 'buttons' | 'factory' | 'lighting';

export interface ResetInput {
  kind: ResetKind;
  /** The UI asked the user; the main process refuses anything else. */
  confirmed: true;
}

export interface Settings {
  openAtLogin: boolean;
}

export interface AppState {
  devices: DeviceSnapshot[];
  ngenuityRunning: boolean;
  platform: string;
}

export interface WriteOutcome {
  /** Confirmation shown to the user. */
  message: string;
  /** Re-read after the write (absent when the re-read failed). */
  snapshot?: DeviceSnapshot;
}

export type AppEvent =
  | { type: 'device-attached'; snapshot: DeviceSnapshot }
  | { type: 'device-detached'; id: string; model: string }
  | { type: 'device-updated'; snapshot: DeviceSnapshot }
  | { type: 'ngenuity-running'; running: boolean; processes: string[] };

export interface HyperxApi {
  listDevices(): Promise<Result<AppState>>;
  refresh(id: string): Promise<Result<DeviceSnapshot>>;
  applyLighting(id: string, input: LightingInput): Promise<Result<WriteOutcome>>;
  setPerformance(id: string, input: PerformanceInput): Promise<Result<WriteOutcome>>;
  applyRemap(id: string, input: RemapInput): Promise<Result<WriteOutcome>>;
  reset(id: string, input: ResetInput): Promise<Result<WriteOutcome>>;
  getSettings(): Promise<Result<Settings>>;
  setSettings(s: Settings): Promise<Result<Settings>>;
  /** Returns the unsubscribe function. */
  onEvent(cb: (e: AppEvent) => void): () => void;
}

export type ApiMethod = Exclude<keyof HyperxApi, 'onEvent'>;

export const API_METHODS = [
  'listDevices',
  'refresh',
  'applyLighting',
  'setPerformance',
  'applyRemap',
  'reset',
  'getSettings',
  'setSettings',
] as const satisfies readonly ApiMethod[];

export const channel = (m: ApiMethod) => `hyperx:${m}`;
export const EVENT_CHANNEL = 'hyperx:event';
