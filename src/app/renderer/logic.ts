/** Pure form logic of the renderer (validation, remap file generation). No React here. */
import { KEY_NAMES, MEDIA, keyUsage } from '../../devices/hid-usage.js';
import type { Limits } from '../../services/snapshot-types.js';
import type { ActionInput, MacroInput, MacroStepInput, RemapFileInput } from '../shared/ipc.js';

export { KEY_NAMES };
export const MEDIA_KEYS = Object.keys(MEDIA);

export const HEX_RE = /^#[0-9a-f]{6}$/i;
export const isHexColor = (s: string) => HEX_RE.test(s.trim());

// ------------------------------------------------------------------ performance

/** Error for one DPI field, or null when valid. */
export function dpiError(raw: string, l: Limits): string | null {
  if (raw.trim() === '') return 'informe um valor';
  const n = Number(raw);
  if (!Number.isInteger(n)) return 'use um número inteiro';
  if (n < l.dpiMin || n > l.dpiMax) return `faixa ${l.dpiMin}–${l.dpiMax}`;
  if (n % l.dpiStep !== 0) return `use múltiplos de ${l.dpiStep}`;
  return null;
}

export interface PerformanceForm {
  stages: string[];
  /** 1-based */
  activeStage: number;
  pollingHz: number;
  save: boolean;
}

export function performanceErrors(f: PerformanceForm, l: Limits): { stages: (string | null)[]; form: string | null } {
  const stages = f.stages.map((s) => dpiError(s, l));
  let form: string | null = null;
  if (f.stages.length < 1 || f.stages.length > l.maxStages) form = `use de 1 a ${l.maxStages} estágios`;
  else if (f.activeStage < 1 || f.activeStage > f.stages.length) form = 'escolha o estágio ativo';
  else if (!l.polling.includes(f.pollingHz)) form = 'polling não suportado';
  return { stages, form };
}

export const performanceValid = (f: PerformanceForm, l: Limits) => {
  const e = performanceErrors(f, l);
  return !e.form && e.stages.every((x) => x === null);
};

// ------------------------------------------------------------------ buttons and macros

export type ActionType = ActionInput['type'];

export const ACTION_LABEL: Record<ActionType, string> = {
  default: 'Padrão de fábrica',
  disabled: 'Desabilitado',
  mouse: 'Clique',
  key: 'Tecla',
  scroll: 'Rolagem',
  media: 'Mídia',
  dpi: 'Função de DPI',
  macro: 'Macro',
};

export const BUTTON_LABEL: Record<string, string> = {
  left: 'Esquerdo',
  right: 'Direito',
  middle: 'Meio (roda)',
  back: 'Voltar',
  forward: 'Avançar',
  dpi: 'Botão de DPI',
};

export type StepKind = 'tap' | 'down' | 'up' | 'delay';

export interface MacroStepForm {
  kind: StepKind;
  /** Key / "mouse:left" / "wheel:up", or the delay in ms. */
  value: string;
}

export interface MacroForm {
  play: NonNullable<MacroInput['play']>;
  repeat: number;
  steps: MacroStepForm[];
}

export interface BindingForm {
  type: ActionType;
  key: string;
  button: 'left' | 'right' | 'middle' | 'back' | 'forward';
  double: boolean;
  direction: 'up' | 'down';
  media: string;
  dpiFn: 'cycle-up' | 'cycle-down' | 'up' | 'down' | 'clutch';
  macro: MacroForm;
}

export const emptyMacro = (): MacroForm => ({ play: 'once', repeat: 1, steps: [{ kind: 'tap', value: 'A' }] });

export const defaultBinding = (): BindingForm => ({
  type: 'default',
  key: 'F13',
  button: 'left',
  double: false,
  direction: 'up',
  media: 'play-pause',
  dpiFn: 'cycle-up',
  macro: emptyMacro(),
});

/** Number of actions the mouse stores for a macro (a tap is a press and a release). */
export function macroActionCount(m: MacroForm): number {
  return m.steps.reduce((n, s) => n + (s.kind === 'tap' ? 2 : s.kind === 'delay' ? 0 : 1), 0);
}

function stepTargetError(v: string): string | null {
  const s = v.trim();
  if (!s) return 'informe a tecla';
  if (s.startsWith('mouse:')) return ['left', 'right', 'middle', 'back', 'forward'].includes(s.slice(6)) ? null : 'botão de mouse desconhecido';
  if (s.startsWith('wheel:')) return ['up', 'down'].includes(s.slice(6)) ? null : 'use wheel:up ou wheel:down';
  return keyUsage(s) === undefined ? `tecla desconhecida "${s}"` : null;
}

export interface RemapBuild {
  file: RemapFileInput;
  /** Problems by button (and "<button>.steps.<i>" for macro steps). */
  errors: Record<string, string>;
  /** The left button is changed: the user must confirm explicitly. */
  changesLeftClick: boolean;
  macroCounts: Record<string, number>;
}

/** Builds the same JSON the CLI's `remap apply` takes, and reports every problem before sending. */
export function buildRemap(bindings: Record<string, BindingForm>, save: boolean, limits: Pick<Limits, 'macroActions'>): RemapBuild {
  const file: RemapFileInput = { save, profile: 1, bindings: {}, macros: {} };
  const errors: Record<string, string> = {};
  const macroCounts: Record<string, number> = {};
  let changesLeftClick = false;
  for (const [button, b] of Object.entries(bindings)) {
    let action: ActionInput;
    switch (b.type) {
      case 'default':
        continue;
      case 'disabled':
        action = { type: 'disabled' };
        break;
      case 'key':
        if (keyUsage(b.key) === undefined) errors[button] = `tecla desconhecida "${b.key}"`;
        action = { type: 'key', key: b.key };
        break;
      case 'mouse':
        action = { type: 'mouse', button: b.button, ...(b.double ? { double: true } : {}) };
        break;
      case 'scroll':
        action = { type: 'scroll', direction: b.direction };
        break;
      case 'media':
        action = { type: 'media', media: b.media };
        break;
      case 'dpi':
        action = { type: 'dpi', fn: b.dpiFn };
        break;
      case 'macro': {
        const name = `botao_${button}`;
        const steps: MacroStepInput[] = [];
        b.macro.steps.forEach((s, i) => {
          if (s.kind === 'delay') {
            const ms = Number(s.value);
            if (!Number.isInteger(ms) || ms < 0 || ms > 65535) errors[`${button}.steps.${i}`] = 'atraso de 0 a 65535 ms';
            else if (i === 0) errors[`${button}.steps.${i}`] = 'a macro não pode começar com atraso';
            steps.push({ delay: ms });
            return;
          }
          const err = stepTargetError(s.value);
          if (err) errors[`${button}.steps.${i}`] = err;
          steps.push({ [s.kind]: s.value.trim() } as MacroStepInput);
        });
        const count = macroActionCount(b.macro);
        macroCounts[button] = count;
        if (b.macro.steps.length === 0) errors[button] = 'a macro precisa de pelo menos um passo';
        else if (count > limits.macroActions) errors[button] = `a macro tem ${count} ações; o limite do mouse é ${limits.macroActions}`;
        file.macros![name] = { play: b.macro.play, repeat: b.macro.repeat, steps };
        action = { type: 'macro', macro: name };
        break;
      }
    }
    if (button === 'left' && !(action.type === 'mouse' && action.button === 'left' && !('double' in action && action.double))) {
      changesLeftClick = true;
    }
    file.bindings[button] = action;
  }
  return { file, errors, changesLeftClick, macroCounts };
}
