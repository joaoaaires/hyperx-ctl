import { CHARGE_LABEL, CONNECTION_LABEL, STATUS_LABEL, type DeviceSnapshot } from '../../shared/snapshot.js';
import { useStore } from '../store.js';

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const { state } = useStore();
  const devices = state.order.map((id) => state.devices[id]!).filter(Boolean);
  if (!state.loaded) return <p className="muted">Procurando periféricos…</p>;
  if (devices.length === 0) {
    return (
      <div className="empty" data-testid="empty">
        <h2>Nenhum periférico encontrado</h2>
        <p>Conecte o HyperX Alloy MKW100 ou o Pulsefire Haste 2 Wireless (pelo cabo ou pelo dongle) e ele aparecerá aqui.</p>
      </div>
    );
  }
  return (
    <ul className="cards">
      {devices.map((d) => (
        <li key={d.id}>
          <DeviceCard device={d} onOpen={() => onOpen(d.id)} />
        </li>
      ))}
    </ul>
  );
}

export function DeviceCard({ device: d, onOpen }: { device: DeviceSnapshot; onOpen: () => void }) {
  return (
    <button type="button" className="card" onClick={onOpen} aria-label={`Abrir ${d.model}`}>
      <span className="card-kind">{d.kind === 'keyboard' ? 'Teclado' : 'Mouse'}</span>
      <span className="card-model">{d.model}</span>
      <span className="card-meta">
        <span>{CONNECTION_LABEL[d.connection]}</span>
        <StatusBadge device={d} />
      </span>
      {d.kind === 'mouse' && (
        <span className="card-battery" data-testid="battery">
          {d.battery ? (
            <>
              <BatteryBar level={d.battery.level} />
              {d.battery.level}% · {CHARGE_LABEL[d.battery.state]}
              {d.stale ? ' (última leitura)' : ''}
            </>
          ) : (
            'bateria indisponível'
          )}
        </span>
      )}
    </button>
  );
}

export function StatusBadge({ device }: { device: DeviceSnapshot }) {
  return <span className={`badge badge-${device.status}`}>{STATUS_LABEL[device.status]}</span>;
}

export function BatteryBar({ level }: { level: number }) {
  return (
    <span className={`battery ${level <= 15 ? 'battery-low' : ''}`} aria-hidden>
      <span style={{ width: `${Math.max(0, Math.min(100, level))}%` }} />
    </span>
  );
}
