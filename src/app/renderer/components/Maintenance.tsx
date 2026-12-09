import { useState } from 'react';
import type { ResetKind } from '../../shared/ipc.js';
import type { DeviceSnapshot, Feature } from '../../shared/snapshot.js';
import { useApi, useOperation } from '../store.js';
import { ConfirmDialog, Section } from './ui.js';

interface ResetAction {
  kind: ResetKind;
  feature: Feature;
  label: string;
  description: string;
  confirmTitle: string;
  confirmText: string;
  danger?: boolean;
}

const ACTIONS: ResetAction[] = [
  {
    kind: 'buttons',
    feature: 'reset-buttons',
    label: 'Restaurar botões e macros',
    description: 'Volta todos os botões ao comportamento de fábrica e apaga as macros do perfil 1.',
    confirmTitle: 'Restaurar botões e macros?',
    confirmText: 'Todos os botões voltam ao padrão de fábrica e as macros gravadas no perfil 1 são apagadas.',
  },
  {
    kind: 'factory',
    feature: 'factory-reset',
    label: 'Reset de fábrica',
    description: 'Apaga toda a configuração do mouse.',
    confirmTitle: 'Reset de fábrica do mouse?',
    confirmText: 'DPI, iluminação e botões serão apagados e o mouse volta à configuração de fábrica. Isso não pode ser desfeito.',
    danger: true,
  },
  {
    kind: 'lighting',
    feature: 'reset-lighting',
    label: 'Restaurar iluminação de fábrica',
    description: 'Volta o teclado à onda colorida de fábrica.',
    confirmTitle: 'Restaurar a iluminação do teclado?',
    confirmText: 'O teclado volta à onda colorida de fábrica, com brilho máximo.',
  },
];

export function Maintenance({ device: d }: { device: DeviceSnapshot }) {
  const api = useApi();
  const op = useOperation(d.id);
  const [pending, setPending] = useState<ResetAction | null>(null);
  const actions = ACTIONS.filter((a) => d.features[a.feature] !== undefined);

  const confirm = () => {
    const a = pending;
    setPending(null);
    if (a) void op.run(`${a.label}…`, () => api.reset(d.id, { kind: a.kind, confirmed: true }));
  };

  return (
    <Section title="Manutenção">
      <ul className="maintenance">
        {actions.map((a) => {
          const f = d.features[a.feature]!;
          return (
            <li key={a.kind}>
              <div>
                <strong>{a.label}</strong>
                <p className="muted">{a.description}</p>
                {!f.enabled && <p className="notice notice-muted">{f.reason}</p>}
              </div>
              <button type="button" className={a.danger ? 'danger' : ''} disabled={!f.enabled || !!op.busy} onClick={() => setPending(a)}>
                {a.label}
              </button>
            </li>
          );
        })}
      </ul>
      {pending && (
        <ConfirmDialog title={pending.confirmTitle} confirmLabel={pending.label} danger={pending.danger} onConfirm={confirm} onCancel={() => setPending(null)}>
          <p>{pending.confirmText}</p>
        </ConfirmDialog>
      )}
    </Section>
  );
}
