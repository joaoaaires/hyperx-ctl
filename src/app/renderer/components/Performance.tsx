import { useState } from 'react';
import type { DeviceSnapshot } from '../../shared/snapshot.js';
import { performanceErrors, type PerformanceForm } from '../logic.js';
import { useApi, useOperation } from '../store.js';
import { DisabledNotice, Section } from './ui.js';

const fromSnapshot = (d: DeviceSnapshot): PerformanceForm =>
  d.performance
    ? { stages: d.performance.stages.map((s) => String(s.dpi)), activeStage: d.performance.activeStage, pollingHz: d.performance.pollingHz, save: false }
    : { stages: ['800', '1600', '3200'], activeStage: 2, pollingHz: 1000, save: false };

export function Performance({ device: d }: { device: DeviceSnapshot }) {
  const api = useApi();
  const op = useOperation(d.id);
  const limits = d.limits!;
  const feature = d.features.performance;
  const [form, setForm] = useState<PerformanceForm>(() => fromSnapshot(d));
  const errors = performanceErrors(form, limits);
  const valid = !errors.form && errors.stages.every((e) => e === null);
  const disabled = !feature?.enabled;
  const canApply = !disabled && valid && !op.busy;

  const setStage = (i: number, v: string) => setForm((f) => ({ ...f, stages: f.stages.map((s, j) => (j === i ? v : s)) }));
  const addStage = () => setForm((f) => ({ ...f, stages: [...f.stages, f.stages.at(-1) ?? '800'] }));
  const removeStage = (i: number) =>
    setForm((f) => {
      const stages = f.stages.filter((_, j) => j !== i);
      const activeStage = f.activeStage > stages.length ? stages.length : f.activeStage > i + 1 ? f.activeStage - 1 : f.activeStage;
      return { ...f, stages, activeStage: Math.max(1, activeStage) };
    });

  const apply = async () => {
    if (!canApply) return;
    const ok = await op.run('Aplicando DPI e polling…', async () => {
      const r = await api.setPerformance(d.id, { stages: form.stages.map(Number), activeStage: form.activeStage, pollingHz: form.pollingHz, save: form.save });
      // Show what the mouse reports after the write.
      if (r.ok && r.value.snapshot) setForm({ ...fromSnapshot(r.value.snapshot), save: form.save });
      return r;
    });
    return ok;
  };

  return (
    <Section title="Desempenho">
      <DisabledNotice feature={feature} />
      {!d.performance && d.status === 'ok' && (
        <p className="notice notice-muted">O mouse não informou os estágios atuais; informe todos os valores.</p>
      )}
      <fieldset disabled={disabled} className="form">
        <table className="stages">
          <thead>
            <tr>
              <th>Ativo</th>
              <th>Estágio</th>
              <th>DPI</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {form.stages.map((s, i) => {
              const color = d.performance?.stages[i]?.color;
              return (
                <tr key={i}>
                  <td>
                    <input
                      type="radio"
                      name="active-stage"
                      checked={form.activeStage === i + 1}
                      onChange={() => setForm((f) => ({ ...f, activeStage: i + 1 }))}
                      aria-label={`Estágio ${i + 1} ativo`}
                    />
                  </td>
                  <td>
                    {color && <span className="swatch" style={{ background: color }} />} {i + 1}
                  </td>
                  <td>
                    <input
                      type="number"
                      value={s}
                      min={limits.dpiMin}
                      max={limits.dpiMax}
                      step={limits.dpiStep}
                      onChange={(e) => setStage(i, e.target.value)}
                      aria-label={`DPI do estágio ${i + 1}`}
                      aria-invalid={errors.stages[i] !== null}
                    />
                    {errors.stages[i] && <span className="field-error">{errors.stages[i]}</span>}
                  </td>
                  <td>
                    <button type="button" className="link" onClick={() => removeStage(i)} disabled={form.stages.length <= 1} aria-label={`Remover estágio ${i + 1}`}>
                      remover
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" onClick={addStage} disabled={form.stages.length >= limits.maxStages}>
          Adicionar estágio
        </button>
        <p className="muted">
          {limits.dpiMin}–{limits.dpiMax} DPI, em passos de {limits.dpiStep}; até {limits.maxStages} estágios.
        </p>

        <label>
          Polling rate
          <select value={form.pollingHz} onChange={(e) => setForm((f) => ({ ...f, pollingHz: Number(e.target.value) }))} aria-label="Polling rate">
            {limits.polling.map((p) => (
              <option key={p} value={p}>
                {p} Hz
              </option>
            ))}
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={form.save} onChange={(e) => setForm((f) => ({ ...f, save: e.target.checked }))} />
          Gravar no mouse (perfil onboard)
        </label>
        {errors.form && <p className="field-error">{errors.form}</p>}
      </fieldset>
      <div className="actions">
        <button type="button" className="primary" onClick={() => void apply()} disabled={!canApply}>
          Aplicar
        </button>
      </div>
    </Section>
  );
}
