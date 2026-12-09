import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { AppEvent, AppState, DeviceSnapshot, HyperxApi, IpcError, Result, WriteOutcome } from '../shared/ipc.js';

// ------------------------------------------------------------------ API access

const ApiContext = createContext<HyperxApi | null>(null);

export function useApi(): HyperxApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('ApiContext ausente');
  return api;
}

// ------------------------------------------------------------------ state

export type OpResult = { kind: 'success'; message: string } | { kind: 'error'; error: IpcError };

export interface State {
  loaded: boolean;
  loadError?: IpcError;
  order: string[];
  devices: Record<string, DeviceSnapshot>;
  ngenuity: { running: boolean; processes: string[] };
  platform: string;
  /** Device ids with an operation running (writes are blocked meanwhile). */
  busy: Record<string, string | undefined>;
  /** Last operation result per device. */
  results: Record<string, OpResult | undefined>;
}

export type Action =
  | { type: 'loaded'; state: AppState }
  | { type: 'load-failed'; error: IpcError }
  | { type: 'event'; event: AppEvent }
  | { type: 'snapshot'; snapshot: DeviceSnapshot }
  | { type: 'busy'; id: string; label: string | undefined }
  | { type: 'result'; id: string; result: OpResult | undefined };

export const initialState: State = {
  loaded: false,
  order: [],
  devices: {},
  ngenuity: { running: false, processes: [] },
  platform: '',
  busy: {},
  results: {},
};

const upsert = (s: State, snap: DeviceSnapshot): State => ({
  ...s,
  order: s.order.includes(snap.id) ? s.order : [...s.order, snap.id],
  devices: { ...s.devices, [snap.id]: snap },
});

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': {
      const base = { ...s, loaded: true, loadError: undefined, ngenuity: { running: a.state.ngenuityRunning, processes: [] }, platform: a.state.platform };
      return a.state.devices.reduce(upsert, { ...base, order: [], devices: {} });
    }
    case 'load-failed':
      return { ...s, loaded: true, loadError: a.error };
    case 'snapshot':
      return s.devices[a.snapshot.id] ? upsert(s, a.snapshot) : s;
    case 'busy':
      return { ...s, busy: { ...s.busy, [a.id]: a.label } };
    case 'result':
      return { ...s, results: { ...s.results, [a.id]: a.result } };
    case 'event': {
      const e = a.event;
      switch (e.type) {
        case 'device-attached':
        case 'device-updated':
          return e.type === 'device-updated' && !s.devices[e.snapshot.id] ? s : upsert(s, e.snapshot);
        case 'device-detached': {
          const { [e.id]: _gone, ...devices } = s.devices;
          const { [e.id]: _b, ...busy } = s.busy;
          const { [e.id]: _r, ...results } = s.results;
          return { ...s, devices, busy, results, order: s.order.filter((x) => x !== e.id) };
        }
        case 'ngenuity-running':
          return { ...s, ngenuity: { running: e.running, processes: e.processes } };
      }
    }
  }
}

const StoreContext = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreContext ausente');
  return ctx;
}

export function AppProvider({ api, children }: { api: HyperxApi; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  useEffect(() => {
    // Subscribe first so nothing that happens during the initial load is lost.
    const off = api.onEvent((event) => dispatch({ type: 'event', event }));
    void api.listDevices().then((r) => dispatch(r.ok ? { type: 'loaded', state: r.value } : { type: 'load-failed', error: r.error }));
    return off;
  }, [api]);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return (
    <ApiContext.Provider value={api}>
      <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
    </ApiContext.Provider>
  );
}

// ------------------------------------------------------------------ operations

/**
 * Runs one operation on a device: shows progress, refuses a second one while the first runs
 * (repeated clicks), stores the result and the re-read snapshot.
 */
export function useOperation(id: string) {
  const { state, dispatch } = useStore();
  const running = useRef(false);
  const busy = state.busy[id];
  const result = state.results[id];

  const run = useCallback(
    async (label: string, op: () => Promise<Result<WriteOutcome>>): Promise<boolean> => {
      if (running.current || state.busy[id]) return false;
      running.current = true;
      dispatch({ type: 'busy', id, label });
      dispatch({ type: 'result', id, result: undefined });
      try {
        const r = await op();
        if (r.ok) {
          if (r.value.snapshot) dispatch({ type: 'snapshot', snapshot: r.value.snapshot });
          dispatch({ type: 'result', id, result: { kind: 'success', message: r.value.message } });
        } else {
          dispatch({ type: 'result', id, result: { kind: 'error', error: r.error } });
        }
        return r.ok;
      } catch (e) {
        dispatch({ type: 'result', id, result: { kind: 'error', error: { code: 'INTERNAL', message: String(e) } } });
        return false;
      } finally {
        running.current = false;
        dispatch({ type: 'busy', id, label: undefined });
      }
    },
    [dispatch, id, state.busy],
  );

  const clear = useCallback(() => dispatch({ type: 'result', id, result: undefined }), [dispatch, id]);

  return { busy, result, run, clear };
}
