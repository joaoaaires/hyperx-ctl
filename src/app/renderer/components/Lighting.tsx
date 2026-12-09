import { useState } from 'react';
import type { LightingInput } from '../../shared/ipc.js';
import type { DeviceSnapshot } from '../../shared/snapshot.js';
import { isHexColor } from '../logic.js';
import { useApi, useOperation } from '../store.js';
import { DisabledNotice, Section } from './ui.js';

const EFFECT_LABEL: Record<string, string> = {
  solid: 'Estático',
  breathing: 'Respiração',
  cycle: 'Ciclo de cores',
  wave: 'Onda',
  stacking: 'Empilhamento',
};

const DIRECTIONS = ['Esquerda → direita', 'Direita → esquerda', 'Cima → baixo', 'Baixo → cima'];
/** Effects that use a single colour (the others run their own palette). */
const USES_COLOR = new Set(['solid', 'breathing']);

export function Lighting({ device: d }: { device: DeviceSnapshot }) {
  const api = useApi();
  const op = useOperation(d.id);
  const feature = d.features.lighting;
  const last = d.lastLighting;
  const effects = d.lighting.effects;
  const [effect, setEffect] = useState(last && effects.includes(last.effect) ? last.effect : 'solid');
  const [color, setColor] = useState(last?.color ?? '#ff0000');
  const [brightness, setBrightness] = useState(last?.brightness ?? 100);
  const [speed, setSpeed] = useState(last?.speed ?? 3);
  const [direction, setDirection] = useState(last?.direction ?? 0);
  const [save, setSave] = useState(false);

  const colorOk = isHexColor(color);
  const disabled = !feature?.enabled;
  const canApply = !disabled && colorOk && !op.busy;

  const apply = () => {
    if (!canApply) return;
    const input: LightingInput = { effect, color: color.trim(), brightness };
    if (d.lighting.speed) input.speed = speed;
    if (d.lighting.direction) input.direction = direction;
    if (d.lighting.save) input.save = save;
    void op.run('Aplicando a iluminação…', () => api.applyLighting(d.id, input));
  };

  return (
    <Section title="Iluminação">
      <DisabledNotice feature={feature} />
      <fieldset disabled={disabled} className="form">
        <label>
          Efeito
          <select value={effect} onChange={(e) => setEffect(e.target.value)} aria-label="Efeito">
            {effects.map((e) => (
              <option key={e} value={e}>
                {EFFECT_LABEL[e] ?? e}
              </option>
            ))}
          </select>
        </label>

        <div className="row">
          <label>
            Cor
            <input type="color" value={colorOk ? color : '#000000'} onChange={(e) => setColor(e.target.value)} aria-label="Seletor de cor" />
          </label>
          <label>
            Hex
            <input
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Cor em hexadecimal"
              aria-invalid={!colorOk}
              maxLength={7}
              spellCheck={false}
            />
          </label>
          {!colorOk && <span className="field-error">use #RRGGBB</span>}
          {colorOk && !USES_COLOR.has(effect) && <span className="muted">este efeito usa a própria paleta</span>}
        </div>

        <label>
          Brilho: {brightness}%
          <input type="range" min={0} max={100} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} aria-label="Brilho" />
        </label>

        {d.lighting.speed && (
          <label>
            Velocidade: {speed}
            <input type="range" min={1} max={5} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Velocidade" />
          </label>
        )}

        {d.lighting.direction && (effect === 'wave' || effect === 'stacking') && (
          <label>
            Direção
            <select value={direction} onChange={(e) => setDirection(Number(e.target.value))} aria-label="Direção">
              {DIRECTIONS.map((label, i) => (
                <option key={i} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}

        {d.lighting.save && (
          <label className="check">
            <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
            Gravar no mouse (perfil onboard)
          </label>
        )}
      </fieldset>
      <div className="actions">
        <button type="button" className="primary" onClick={apply} disabled={!canApply}>
          Aplicar
        </button>
      </div>
    </Section>
  );
}
