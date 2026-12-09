import { useState } from 'react';
import { CHARGE_LABEL, CONNECTION_LABEL, type DeviceSnapshot, type Feature } from '../../shared/snapshot.js';
import { useApi, useOperation } from '../store.js';
import { Buttons } from './Buttons.js';
import { BatteryBar, StatusBadge } from './Home.js';
import { Lighting } from './Lighting.js';
import { Maintenance } from './Maintenance.js';
import { Performance } from './Performance.js';
import { OpFeedback } from './ui.js';

type Tab = 'lighting' | 'performance' | 'buttons' | 'maintenance';

const TAB_LABEL: Record<Tab, string> = {
  lighting: 'Iluminação',
  performance: 'Desempenho',
  buttons: 'Botões e macros',
  maintenance: 'Manutenção',
};

/** Tabs come from the snapshot's features: a feature the model lacks has no tab at all. */
export function tabsFor(d: DeviceSnapshot): Tab[] {
  const has = (f: Feature) => d.features[f] !== undefined;
  const tabs: Tab[] = [];
  if (has('lighting')) tabs.push('lighting');
  if (has('performance')) tabs.push('performance');
  if (has('buttons')) tabs.push('buttons');
  if (has('reset-buttons') || has('factory-reset') || has('reset-lighting')) tabs.push('maintenance');
  return tabs;
}

export function DeviceView({ device: d }: { device: DeviceSnapshot }) {
  const api = useApi();
  const op = useOperation(d.id);
  const tabs = tabsFor(d);
  const [tab, setTab] = useState<Tab>(tabs[0] ?? 'lighting');
  const current = tabs.includes(tab) ? tab : tabs[0];

  const refresh = () =>
    op.run('Lendo o estado…', async () => {
      const r = await api.refresh(d.id);
      return r.ok ? { ok: true as const, value: { message: 'Estado atualizado', snapshot: r.value } } : r;
    });

  const failed = d.status === 'in-use' || d.status === 'no-response' || d.status === 'mouse-unavailable';

  return (
    <div className="device">
      <header className="device-head">
        <div>
          <p className="eyebrow">{d.kind === 'keyboard' ? 'Teclado' : 'Mouse'}</p>
          <h1>{d.model}</h1>
          <p className="device-meta">
            <span>Conexão: {CONNECTION_LABEL[d.connection]}</span>
            <span>Firmware {d.firmware}</span>
            <StatusBadge device={d} />
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={!!op.busy}>
          Atualizar
        </button>
      </header>

      {failed && (
        <div className={`notice ${d.status === 'mouse-unavailable' ? 'notice-muted' : 'notice-warn'}`} role="alert" data-testid="status-problem">
          <strong>{d.detail}</strong>
          {d.hint && <span className="hint">Dica: {d.hint}</span>}
          <button type="button" onClick={refresh} disabled={!!op.busy}>
            Tentar de novo
          </button>
        </div>
      )}

      <dl className="facts">
        {d.kind === 'mouse' && (
          <div>
            <dt>Bateria</dt>
            <dd data-testid="battery">
              {d.battery ? (
                <>
                  <BatteryBar level={d.battery.level} /> {d.battery.level}% · {CHARGE_LABEL[d.battery.state]}
                  {d.stale ? ' (última leitura)' : ''}
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
        )}
        {d.performance && (
          <div>
            <dt>DPI ativo</dt>
            <dd>
              {d.performance.stages[d.performance.activeStage - 1]?.dpi ?? '—'} DPI (estágio {d.performance.activeStage}) · {d.performance.pollingHz} Hz
            </dd>
          </div>
        )}
        {d.layout && (
          <div>
            <dt>Layout</dt>
            <dd>
              {d.layout.layout} (país {d.layout.countryCode})
            </dd>
          </div>
        )}
        {d.kind === 'keyboard' && (
          <div>
            <dt>Iluminação</dt>
            <dd data-testid="last-lighting">
              {d.lastLighting ? (
                <>
                  <span className="swatch" style={{ background: d.lastLighting.color }} /> {d.lastLighting.effect}, brilho {d.lastLighting.brightness}% —
                  última aplicada por esta ferramenta
                </>
              ) : (
                'desconhecida (o teclado não informa a iluminação; nenhuma foi aplicada por esta ferramenta)'
              )}
            </dd>
          </div>
        )}
      </dl>

      <OpFeedback busy={op.busy} result={op.result} onDismiss={op.clear} />

      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={t === current} className={t === current ? 'active' : ''} onClick={() => setTab(t)}>
            {TAB_LABEL[t]}
          </button>
        ))}
      </nav>

      <div className="tab-panel" role="tabpanel">
        {current === 'lighting' && <Lighting device={d} />}
        {current === 'performance' && <Performance device={d} />}
        {current === 'buttons' && <Buttons device={d} />}
        {current === 'maintenance' && <Maintenance device={d} />}
      </div>
    </div>
  );
}
