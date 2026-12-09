import { useEffect, useState } from 'react';
import type { IpcError, Settings as SettingsValue } from '../../shared/ipc.js';
import { useApi, useStore } from '../store.js';
import { OpFeedback, Section } from './ui.js';

export function Settings() {
  const api = useApi();
  const { state } = useStore();
  const [settings, setSettings] = useState<SettingsValue | null>(null);
  const [error, setError] = useState<IpcError | null>(null);

  useEffect(() => {
    void api.getSettings().then((r) => (r.ok ? setSettings(r.value) : setError(r.error)));
  }, [api]);

  const toggle = async (openAtLogin: boolean) => {
    const r = await api.setSettings({ openAtLogin });
    if (r.ok) setSettings(r.value);
    else setError(r.error);
  };

  const system = state.platform === 'win32' ? 'o Windows' : 'o sistema';
  return (
    <div className="device">
      <h1>Configurações</h1>
      <Section title="Inicialização">
        <label className="check">
          <input type="checkbox" disabled={!settings} checked={settings?.openAtLogin ?? false} onChange={(e) => void toggle(e.target.checked)} />
          Iniciar com {system}, direto na bandeja (sem abrir a janela)
        </label>
        <p className="muted">Fechar a janela mantém o app na bandeja, detectando os periféricos. Para encerrar, use "Sair" no menu do ícone da bandeja.</p>
        {error && <OpFeedback result={{ kind: 'error', error }} />}
      </Section>
      <Section title="Convivência com outros programas">
        <p className="muted">
          O app só abre um periférico durante cada leitura ou gravação. A CLI <code>hyperx-ctl</code> funciona com o app aberto. Com o HyperX NGENUITY
          aberto as operações podem falhar por timeout: feche-o (inclusive o NGenuity2Helper.exe).
        </p>
      </Section>
    </div>
  );
}
