import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/app/renderer/App.js';
import { AppProvider } from '../../src/app/renderer/store.js';
import type { AppEvent, DeviceSnapshot, HyperxApi, Result, WriteOutcome } from '../../src/app/shared/ipc.js';
import { initialSnapshot } from '../../src/services/snapshot.js';
import { keyboard, mouse } from '../helpers.js';

export const kbSnap = (extra: Partial<DeviceSnapshot> = {}): DeviceSnapshot => ({
  ...initialSnapshot(keyboard()),
  status: 'ok',
  features: { lighting: { enabled: true }, 'reset-lighting': { enabled: true } },
  readAt: 1,
  ...extra,
});

export const mouseSnap = (conn: 'dongle' | 'wired' = 'dongle', extra: Partial<DeviceSnapshot> = {}): DeviceSnapshot => {
  const base = initialSnapshot(mouse(conn));
  const dongleOnly = { enabled: false, reason: 'só funciona pelo dongle: pelo cabo o mouse recusa os comandos de botões e macros' };
  return {
    ...base,
    status: 'ok',
    firmware: '1100',
    battery: { level: 55, state: 'discharging' },
    performance: {
      pollingHz: 1000,
      activeStage: 2,
      stages: [
        { stage: 1, dpi: 800, color: '#ff0000' },
        { stage: 2, dpi: 1600, color: '#0000ff' },
      ],
    },
    features: {
      lighting: { enabled: true },
      performance: { enabled: true },
      battery: { enabled: true },
      buttons: conn === 'wired' ? dongleOnly : { enabled: true },
      'reset-buttons': conn === 'wired' ? dongleOnly : { enabled: true },
      'factory-reset': { enabled: true },
    },
    readAt: 1,
    ...extra,
  };
};

const ok = <T,>(value: T): Result<T> => ({ ok: true, value });

export function fakeApi(devices: DeviceSnapshot[], overrides: Partial<HyperxApi> = {}) {
  const listeners = new Set<(e: AppEvent) => void>();
  const written = (message: string) => async (): Promise<Result<WriteOutcome>> => ok({ message });
  const api: HyperxApi = {
    listDevices: vi.fn(async () => ok({ devices, ngenuityRunning: false, platform: 'win32' })),
    refresh: vi.fn(async (id: string) => ok(devices.find((d) => d.id === id)!)),
    applyLighting: vi.fn(written('Iluminação aplicada')),
    setPerformance: vi.fn(written('Desempenho aplicado')),
    applyRemap: vi.fn(written('Botões aplicados')),
    reset: vi.fn(written('Restaurado')),
    getSettings: vi.fn(async () => ok({ openAtLogin: false })),
    setSettings: vi.fn(async (s) => ok(s)),
    onEvent: (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    ...overrides,
  };
  return { api, emit: (e: AppEvent) => listeners.forEach((l) => l(e)) };
}

export function renderApp(api: HyperxApi) {
  return render(
    <AppProvider api={api}>
      <App />
    </AppProvider>,
  );
}
