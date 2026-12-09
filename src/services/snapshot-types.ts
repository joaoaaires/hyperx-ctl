/**
 * Read-only picture of a connected peripheral, shared by the desktop app's main process and its
 * renderer. Pure types and constants, no imports: the renderer bundles this file.
 */

export type DeviceKind = 'keyboard' | 'mouse';
export type ConnectionMode = 'wired' | 'dongle';

/**
 * - `reading`: detected, first read still running
 * - `ok`: answered
 * - `mouse-unavailable`: dongle present, mouse off / asleep / out of range / on the cable
 * - `in-use`: could not be opened (another program)
 * - `no-response`: opened but did not answer (typically NGENUITY running)
 */
export type DeviceStatus = 'reading' | 'ok' | 'mouse-unavailable' | 'in-use' | 'no-response';

export type Feature =
  | 'lighting'
  | 'performance'
  | 'battery'
  | 'buttons'
  | 'reset-buttons'
  | 'factory-reset'
  | 'reset-lighting';

export interface FeatureState {
  enabled: boolean;
  /** Why it is disabled. */
  reason?: string;
}

export interface BatteryState {
  level: number;
  state: 'discharging' | 'charging' | 'full' | 'error';
}

export interface PerformanceState {
  pollingHz: number;
  /** 1-based */
  activeStage: number;
  stages: { stage: number; dpi: number; color: string }[];
}

export interface LastLighting {
  effect: string;
  color: string;
  brightness: number;
  speed: number;
  direction: number;
}

export interface LightingOptions {
  effects: readonly string[];
  /** Keyboard: speed 1–5 and wave direction. */
  speed: boolean;
  direction: boolean;
  /** Mouse: may also be written to the onboard profile. */
  save: boolean;
}

export interface Limits {
  dpiMin: number;
  dpiMax: number;
  dpiStep: number;
  maxStages: number;
  polling: readonly number[];
  macroActions: number;
  buttons: readonly string[];
}

export interface DeviceSnapshot {
  id: string;
  model: string;
  kind: DeviceKind;
  connection: ConnectionMode;
  /** Mouse: firmware reported by the mouse; otherwise the USB release of the device. */
  firmware: string;
  status: DeviceStatus;
  /** Why the status is not `ok`. */
  detail?: string;
  hint?: string;
  battery?: BatteryState;
  performance?: PerformanceState;
  /** Keyboard layout reported by the keyboard. */
  layout?: { layout: number; countryCode: number };
  /** Keyboard: the device cannot report its lighting; this is the last one applied by this tool. */
  lastLighting?: LastLighting;
  /** Values shown are from an earlier read (the latest one failed). */
  stale?: boolean;
  /** Only the features the model has are present. */
  features: Partial<Record<Feature, FeatureState>>;
  lighting: LightingOptions;
  limits?: Limits;
  /** ms since epoch of the read that produced this snapshot (0 while reading). */
  readAt: number;
}

export const STATUS_LABEL: Record<DeviceStatus, string> = {
  reading: 'lendo…',
  ok: 'disponível',
  'mouse-unavailable': 'indisponível',
  'in-use': 'em uso',
  'no-response': 'sem resposta',
};

export const CHARGE_LABEL: Record<BatteryState['state'], string> = {
  discharging: 'descarregando',
  charging: 'carregando',
  full: 'carga completa',
  error: 'erro de carga',
};

export const CONNECTION_LABEL: Record<ConnectionMode, string> = { wired: 'cabo', dongle: 'dongle' };
