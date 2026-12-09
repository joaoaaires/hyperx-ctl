import { useEffect, useState } from 'react';
import { DeviceView } from './components/DeviceView.js';
import { Home, StatusBadge } from './components/Home.js';
import { Settings } from './components/Settings.js';
import { useStore } from './store.js';

type View = { page: 'home' } | { page: 'settings' } | { page: 'device'; id: string };

export function App() {
  const { state } = useStore();
  const [view, setView] = useState<View>({ page: 'home' });

  // The device on screen was unplugged: back to the overview.
  useEffect(() => {
    if (view.page === 'device' && !state.devices[view.id]) setView({ page: 'home' });
  }, [view, state.devices]);

  const device = view.page === 'device' ? state.devices[view.id] : undefined;
  const devices = state.order.map((id) => state.devices[id]!).filter(Boolean);

  return (
    <div className="shell">
      <aside className="sidebar">
        <p className="brand">hyperx-ctl</p>
        <nav>
          <button type="button" className={view.page === 'home' ? 'active' : ''} onClick={() => setView({ page: 'home' })}>
            Início
          </button>
          {devices.map((d) => (
            <button
              key={d.id}
              type="button"
              className={view.page === 'device' && view.id === d.id ? 'active' : ''}
              onClick={() => setView({ page: 'device', id: d.id })}
            >
              <span>{d.kind === 'keyboard' ? 'Teclado' : 'Mouse'}</span>
              <StatusBadge device={d} />
            </button>
          ))}
          <button type="button" className={view.page === 'settings' ? 'active' : ''} onClick={() => setView({ page: 'settings' })}>
            Configurações
          </button>
        </nav>
      </aside>
      <main className="content">
        {state.ngenuity.running && (
          <div className="notice notice-warn banner" role="alert" data-testid="ngenuity-banner">
            <strong>O HyperX NGENUITY está em execução{state.ngenuity.processes.length ? ` (${state.ngenuity.processes.join(', ')})` : ''}.</strong>
            <span>Ele disputa o acesso aos periféricos e pode fazer as operações falharem. Feche-o, inclusive o NGenuity2Helper.exe.</span>
          </div>
        )}
        {state.loadError && (
          <div className="notice notice-warn" role="alert">
            {state.loadError.message}
          </div>
        )}
        {view.page === 'home' && <Home onOpen={(id) => setView({ page: 'device', id })} />}
        {view.page === 'settings' && <Settings />}
        {device && <DeviceView key={device.id} device={device} />}
      </main>
    </div>
  );
}
