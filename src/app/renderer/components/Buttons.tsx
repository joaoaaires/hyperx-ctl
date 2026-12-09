import { useMemo, useState } from 'react';
import type { DeviceSnapshot } from '../../shared/snapshot.js';
import {
  ACTION_LABEL,
  BUTTON_LABEL,
  KEY_NAMES,
  MEDIA_KEYS,
  buildRemap,
  defaultBinding,
  type ActionType,
  type BindingForm,
  type MacroForm,
  type StepKind,
} from '../logic.js';
import { useApi, useOperation } from '../store.js';
import { DisabledNotice, Section } from './ui.js';

const ACTIONS = Object.keys(ACTION_LABEL) as ActionType[];
const MOUSE_BUTTONS = ['left', 'right', 'middle', 'back', 'forward'] as const;
const DPI_FNS = { 'cycle-up': 'Próximo estágio', 'cycle-down': 'Estágio anterior', up: 'Aumentar DPI', down: 'Diminuir DPI', clutch: 'DPI de precisão (segurar)' } as const;
const STEP_LABEL: Record<StepKind, string> = { tap: 'Tocar', down: 'Pressionar', up: 'Soltar', delay: 'Esperar (ms)' };
const PLAY_LABEL = { once: 'Uma vez', times: 'Repetir N vezes', toggle: 'Liga/desliga', hold: 'Enquanto segurar' } as const;

export function Buttons({ device: d }: { device: DeviceSnapshot }) {
  const api = useApi();
  const op = useOperation(d.id);
  const limits = d.limits!;
  const feature = d.features.buttons;
  const [bindings, setBindings] = useState<Record<string, BindingForm>>(() => Object.fromEntries(limits.buttons.map((b) => [b, defaultBinding()])));
  const [save, setSave] = useState(false);
  const [leftConfirmed, setLeftConfirmed] = useState(false);

  const built = useMemo(() => buildRemap(bindings, save, limits), [bindings, save, limits]);
  const hasErrors = Object.keys(built.errors).length > 0;
  const nothing = Object.keys(built.file.bindings).length === 0;
  const disabled = !feature?.enabled;
  const canApply = !disabled && !hasErrors && !nothing && (!built.changesLeftClick || leftConfirmed) && !op.busy;

  const update = (button: string, patch: Partial<BindingForm>) => setBindings((b) => ({ ...b, [button]: { ...b[button]!, ...patch } }));
  const updateMacro = (button: string, patch: Partial<MacroForm>) => update(button, { macro: { ...bindings[button]!.macro, ...patch } });

  const apply = () => {
    if (!canApply) return;
    void op.run('Aplicando botões e macros…', () => api.applyRemap(d.id, { file: built.file, allowLeftClick: built.changesLeftClick && leftConfirmed }));
  };

  return (
    <Section title="Botões e macros">
      <DisabledNotice feature={feature} />
      <datalist id="key-names">
        {KEY_NAMES.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
      <fieldset disabled={disabled} className="form">
        <p className="muted">Os botões em "Padrão de fábrica" não são alterados. O conjunto inteiro é validado e aplicado de uma vez.</p>
        {limits.buttons.map((button) => {
          const b = bindings[button]!;
          return (
            <div key={button} className="binding" data-testid={`binding-${button}`}>
              <div className="row">
                <strong className="binding-name">{BUTTON_LABEL[button] ?? button}</strong>
                <select value={b.type} onChange={(e) => update(button, { type: e.target.value as ActionType })} aria-label={`Ação do botão ${BUTTON_LABEL[button] ?? button}`}>
                  {ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {ACTION_LABEL[a]}
                    </option>
                  ))}
                </select>
                {b.type === 'key' && (
                  <input list="key-names" value={b.key} onChange={(e) => update(button, { key: e.target.value })} aria-label={`Tecla do botão ${button}`} aria-invalid={!!built.errors[button]} />
                )}
                {b.type === 'mouse' && (
                  <>
                    <select value={b.button} onChange={(e) => update(button, { button: e.target.value as BindingForm['button'] })} aria-label={`Clique do botão ${button}`}>
                      {MOUSE_BUTTONS.map((m) => (
                        <option key={m} value={m}>
                          {BUTTON_LABEL[m]}
                        </option>
                      ))}
                    </select>
                    <label className="check">
                      <input type="checkbox" checked={b.double} onChange={(e) => update(button, { double: e.target.checked })} /> duplo
                    </label>
                  </>
                )}
                {b.type === 'scroll' && (
                  <select value={b.direction} onChange={(e) => update(button, { direction: e.target.value as 'up' | 'down' })} aria-label={`Rolagem do botão ${button}`}>
                    <option value="up">para cima</option>
                    <option value="down">para baixo</option>
                  </select>
                )}
                {b.type === 'media' && (
                  <select value={b.media} onChange={(e) => update(button, { media: e.target.value })} aria-label={`Mídia do botão ${button}`}>
                    {MEDIA_KEYS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
                {b.type === 'dpi' && (
                  <select value={b.dpiFn} onChange={(e) => update(button, { dpiFn: e.target.value as BindingForm['dpiFn'] })} aria-label={`Função de DPI do botão ${button}`}>
                    {Object.entries(DPI_FNS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {b.type === 'macro' && (
                <MacroEditor
                  button={button}
                  macro={b.macro}
                  count={built.macroCounts[button] ?? 0}
                  limit={limits.macroActions}
                  errors={built.errors}
                  onChange={(patch) => updateMacro(button, patch)}
                />
              )}
              {built.errors[button] && <p className="field-error">{built.errors[button]}</p>}
            </div>
          );
        })}

        {built.changesLeftClick && (
          <label className="check notice notice-warn">
            <input type="checkbox" checked={leftConfirmed} onChange={(e) => setLeftConfirmed(e.target.checked)} />
            Entendo que alterar o clique esquerdo pode deixar o mouse sem clique principal.
          </label>
        )}

        <label className="check">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Gravar no mouse (perfil onboard)
        </label>
      </fieldset>
      <div className="actions">
        <button type="button" className="primary" onClick={apply} disabled={!canApply}>
          Aplicar
        </button>
      </div>
    </Section>
  );
}

function MacroEditor({
  button,
  macro,
  count,
  limit,
  errors,
  onChange,
}: {
  button: string;
  macro: MacroForm;
  count: number;
  limit: number;
  errors: Record<string, string>;
  onChange: (patch: Partial<MacroForm>) => void;
}) {
  const setStep = (i: number, patch: Partial<MacroForm['steps'][number]>) =>
    onChange({ steps: macro.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <div className="macro">
      <div className="row">
        <label>
          Reprodução
          <select value={macro.play} onChange={(e) => onChange({ play: e.target.value as MacroForm['play'] })} aria-label={`Reprodução da macro ${button}`}>
            {Object.entries(PLAY_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {macro.play === 'times' && (
          <label>
            Vezes
            <input type="number" min={1} max={255} value={macro.repeat} onChange={(e) => onChange({ repeat: Math.max(1, Math.min(255, Number(e.target.value) || 1)) })} />
          </label>
        )}
        <span className={count > limit ? 'field-error' : 'muted'} data-testid={`macro-count-${button}`}>
          {count} de {limit} ações
        </span>
      </div>
      <ol className="steps">
        {macro.steps.map((s, i) => (
          <li key={i} className="row">
            <select value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as StepKind, value: e.target.value === 'delay' ? '50' : 'A' })} aria-label={`Tipo do passo ${i + 1}`}>
              {Object.entries(STEP_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input
              list={s.kind === 'delay' ? undefined : 'key-names'}
              type={s.kind === 'delay' ? 'number' : 'text'}
              value={s.value}
              onChange={(e) => setStep(i, { value: e.target.value })}
              aria-label={`Valor do passo ${i + 1}`}
              aria-invalid={!!errors[`${button}.steps.${i}`]}
            />
            <button type="button" className="link" onClick={() => onChange({ steps: macro.steps.filter((_, j) => j !== i) })} aria-label={`Remover passo ${i + 1}`}>
              remover
            </button>
            {errors[`${button}.steps.${i}`] && <span className="field-error">{errors[`${button}.steps.${i}`]}</span>}
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => onChange({ steps: [...macro.steps, { kind: 'tap', value: 'A' }] })}>
        Adicionar passo
      </button>
      <p className="muted">Teclas pelo nome (A, F13, LCtrl…), mouse:left…mouse:forward ou wheel:up / wheel:down.</p>
    </div>
  );
}
