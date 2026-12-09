import { describe, expect, it } from 'vitest';
import { buildRemap, defaultBinding, dpiError, macroActionCount, performanceValid, type BindingForm } from '../../src/app/renderer/logic.js';
import { compileMouse, parseRemap } from '../../src/services/remapping.js';

const limits = { dpiMin: 50, dpiMax: 26000, dpiStep: 50, maxStages: 5, polling: [125, 250, 500, 1000], macroActions: 255, buttons: [] };
const b = (patch: Partial<BindingForm>): BindingForm => ({ ...defaultBinding(), ...patch });

describe('renderer logic', () => {
  it('DPI validation', () => {
    expect(dpiError('1600', limits)).toBeNull();
    expect(dpiError('30000', limits)).toBe('faixa 50–26000');
    expect(dpiError('425', limits)).toBe('use múltiplos de 50');
    expect(dpiError('', limits)).toBe('informe um valor');
    expect(performanceValid({ stages: ['800'], activeStage: 2, pollingHz: 1000, save: false }, limits)).toBe(false);
    expect(performanceValid({ stages: ['800', '1600'], activeStage: 2, pollingHz: 1000, save: true }, limits)).toBe(true);
  });

  it('generates a file the CLI services accept (same format as remap apply)', () => {
    const r = buildRemap(
      {
        left: b({}),
        back: b({ type: 'key', key: 'F13' }),
        middle: b({ type: 'media', media: 'mute' }),
        dpi: b({ type: 'dpi', dpiFn: 'clutch' }),
        forward: b({
          type: 'macro',
          macro: { play: 'times', repeat: 3, steps: [{ kind: 'down', value: 'LCtrl' }, { kind: 'tap', value: 'C' }, { kind: 'delay', value: '50' }, { kind: 'up', value: 'LCtrl' }] },
        }),
      },
      true,
      limits,
    );
    expect(r.errors).toEqual({});
    expect(r.changesLeftClick).toBe(false);
    expect(r.macroCounts).toEqual({ forward: 4 });
    expect(r.file).toEqual({
      save: true,
      profile: 1,
      bindings: {
        back: { type: 'key', key: 'F13' },
        middle: { type: 'media', media: 'mute' },
        dpi: { type: 'dpi', fn: 'clutch' },
        forward: { type: 'macro', macro: 'botao_forward' },
      },
      macros: { botao_forward: { play: 'times', repeat: 3, steps: [{ down: 'LCtrl' }, { tap: 'C' }, { delay: 50 }, { up: 'LCtrl' }] } },
    });
    const plan = compileMouse(parseRemap(r.file));
    expect(plan.groups[0]!.actions).toHaveLength(4);
  });

  it('reports bad keys, a leading delay and the macro limit', () => {
    const r = buildRemap(
      {
        back: b({ type: 'key', key: 'NotAKey' }),
        forward: b({ type: 'macro', macro: { play: 'once', repeat: 1, steps: [{ kind: 'delay', value: '10' }, { kind: 'tap', value: 'mouse:nope' }] } }),
        middle: b({ type: 'macro', macro: { play: 'once', repeat: 1, steps: Array.from({ length: 3 }, () => ({ kind: 'tap' as const, value: 'A' })) } }),
      },
      false,
      { macroActions: 5 },
    );
    expect(r.errors).toEqual({
      back: 'tecla desconhecida "NotAKey"',
      'forward.steps.0': 'a macro não pode começar com atraso',
      'forward.steps.1': 'botão de mouse desconhecido',
      middle: 'a macro tem 6 ações; o limite do mouse é 5',
    });
  });

  it('left click: only a change needs confirmation', () => {
    expect(buildRemap({ left: b({ type: 'mouse', button: 'left' }) }, false, limits).changesLeftClick).toBe(false);
    expect(buildRemap({ left: b({ type: 'mouse', button: 'left', double: true }) }, false, limits).changesLeftClick).toBe(true);
    expect(buildRemap({ left: b({ type: 'disabled' }) }, false, limits).changesLeftClick).toBe(true);
  });

  it('counts a tap as two actions and a delay as none', () => {
    expect(macroActionCount({ play: 'once', repeat: 1, steps: [{ kind: 'tap', value: 'A' }, { kind: 'delay', value: '5' }, { kind: 'down', value: 'B' }] })).toBe(3);
  });
});
