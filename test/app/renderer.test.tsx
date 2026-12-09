// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Result, WriteOutcome } from '../../src/app/shared/ipc.js';
import { fakeApi, kbSnap, mouseSnap, renderApp } from './renderer-helpers.js';

afterEach(cleanup);

const open = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const applyButton = () => screen.getByRole('button', { name: 'Aplicar' });

describe('Início (5.1)', () => {
  it('teclado e mouse conectados: dois cartões, o do mouse com bateria e carga', async () => {
    renderApp(fakeApi([kbSnap(), mouseSnap('dongle')]).api);
    const cards = await screen.findAllByRole('button', { name: /^Abrir / });
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).queryByTestId('battery')).toBeNull();
    expect(within(cards[1]!).getByTestId('battery').textContent).toContain('55% · descarregando');
    expect(cards[1]!.textContent).toContain('dongle');
    expect(cards[1]!.textContent).toContain('disponível');
  });

  it('nada conectado: explica que o periférico aparecerá ao ser conectado', async () => {
    renderApp(fakeApi([]).api);
    expect((await screen.findByTestId('empty')).textContent).toMatch(/Nenhum periférico encontrado.*aparecerá aqui/s);
  });

  it('conexão e desconexão atualizam a lista sem recarregar', async () => {
    const { api, emit } = fakeApi([]);
    renderApp(api);
    await screen.findByTestId('empty');
    act(() => emit({ type: 'device-attached', snapshot: kbSnap({ status: 'reading' }) }));
    expect(await screen.findByRole('button', { name: /Abrir HyperX Alloy MKW100/ })).toBeTruthy();
    act(() => emit({ type: 'device-detached', id: 'mkw100:wired', model: 'HyperX Alloy MKW100' }));
    expect(await screen.findByTestId('empty')).toBeTruthy();
  });
});

describe('Controles conforme as capacidades (5.2)', () => {
  it('teclado: só iluminação e manutenção, sem DPI, bateria ou botões', async () => {
    renderApp(fakeApi([kbSnap()]).api);
    await open(/Abrir HyperX Alloy MKW100/);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Iluminação', 'Manutenção']);
    expect(screen.queryByText(/DPI/)).toBeNull();
    expect(screen.queryByText('Bateria')).toBeNull();
  });

  it('mouse pelo cabo: botões e macros aparecem desabilitados com o motivo', async () => {
    renderApp(fakeApi([mouseSnap('wired')]).api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Botões e macros');
    expect(screen.getByRole('note').textContent).toContain('só funciona pelo dongle');
    expect(applyButton()).toHaveProperty('disabled', true);
    expect(screen.getByLabelText(/Ação do botão Voltar/).matches(':disabled')).toBe(true); // via the disabled fieldset
  });

  it('mouse indisponível: escrita desabilitada com o motivo, últimos valores visíveis', async () => {
    const reason = 'mouse indisponível (desligado, dormindo, fora de alcance ou ligado pelo cabo)';
    const off = { enabled: false, reason };
    const snap = mouseSnap('dongle', {
      status: 'mouse-unavailable',
      stale: true,
      detail: reason,
      features: { lighting: off, performance: off, battery: off, buttons: off, 'reset-buttons': off, 'factory-reset': off },
    });
    renderApp(fakeApi([snap]).api);
    await open(/Abrir HyperX Pulsefire/);
    expect(screen.getByTestId('battery').textContent).toContain('55% · descarregando (última leitura)');
    expect(screen.getByRole('note').textContent).toBe(reason);
    expect(applyButton()).toHaveProperty('disabled', true);
    tab('Desempenho');
    expect(applyButton()).toHaveProperty('disabled', true);
    expect((screen.getByLabelText('DPI do estágio 2') as HTMLInputElement).value).toBe('1600');
  });
});

describe('Iluminação (5.3)', () => {
  it('a lista de efeitos do mouse tem só solid, breathing e cycle', async () => {
    renderApp(fakeApi([mouseSnap()]).api);
    await open(/Abrir HyperX Pulsefire/);
    const opts = within(screen.getByLabelText('Efeito')).getAllByRole('option') as HTMLOptionElement[];
    expect(opts.map((o) => o.value)).toEqual(['solid', 'breathing', 'cycle']);
    expect(screen.queryByLabelText('Velocidade')).toBeNull();
  });

  it('teclado: efeitos do teclado, velocidade e direção da onda', async () => {
    renderApp(fakeApi([kbSnap()]).api);
    await open(/Abrir HyperX Alloy MKW100/);
    const opts = within(screen.getByLabelText('Efeito')).getAllByRole('option') as HTMLOptionElement[];
    expect(opts.map((o) => o.value)).toEqual(['breathing', 'cycle', 'solid', 'wave', 'stacking']);
    expect(screen.getByLabelText('Velocidade')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Efeito'), { target: { value: 'wave' } });
    expect(screen.getByLabelText('Direção')).toBeTruthy();
  });

  it('cor inválida desabilita aplicar; vermelho no teclado vira "última aplicada"', async () => {
    const applied = kbSnap({ lastLighting: { effect: 'solid', color: '#ff0000', brightness: 100, speed: 3, direction: 0 } });
    const { api } = fakeApi([kbSnap()], {
      applyLighting: vi.fn(async (): Promise<Result<WriteOutcome>> => ({ ok: true, value: { message: 'Iluminação aplicada (solid)', snapshot: applied } })),
    });
    renderApp(api);
    await open(/Abrir HyperX Alloy MKW100/);
    const hex = screen.getByLabelText('Cor em hexadecimal');
    fireEvent.change(hex, { target: { value: '#ff00' } });
    expect(applyButton()).toHaveProperty('disabled', true);
    expect(hex.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(hex, { target: { value: '#ff0000' } });
    fireEvent.click(applyButton());
    await screen.findByText('Iluminação aplicada (solid)');
    expect(api.applyLighting).toHaveBeenCalledWith('mkw100:wired', { effect: 'solid', color: '#ff0000', brightness: 100, speed: 3, direction: 0 });
    expect(screen.getByTestId('last-lighting').textContent).toContain('última aplicada por esta ferramenta');
  });

  it('mouse com "gravar no mouse": envia save e mostra que foi salvo', async () => {
    const { api } = fakeApi([mouseSnap()], {
      applyLighting: vi.fn(async (): Promise<Result<WriteOutcome>> => ({ ok: true, value: { message: 'Iluminação aplicada e gravada no mouse' } })),
    });
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    fireEvent.click(screen.getByLabelText(/Gravar no mouse/));
    fireEvent.click(applyButton());
    await screen.findByText('Iluminação aplicada e gravada no mouse');
    expect(api.applyLighting).toHaveBeenCalledWith('haste2:dongle', expect.objectContaining({ save: true }));
  });
});

describe('Desempenho (5.4)', () => {
  it('30000 DPI marca o campo inválido, desabilita aplicar e não envia nada', async () => {
    const { api } = fakeApi([mouseSnap()]);
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Desempenho');
    const field = screen.getByLabelText('DPI do estágio 1');
    fireEvent.change(field, { target: { value: '30000' } });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('faixa 50–26000')).toBeTruthy();
    expect(applyButton()).toHaveProperty('disabled', true);
    fireEvent.click(applyButton());
    expect(api.setPerformance).not.toHaveBeenCalled();
  });

  it('800/1600/3200 com o estágio 2 ativo e gravar: envia e mostra os valores relidos', async () => {
    const reread = mouseSnap('dongle', {
      performance: {
        pollingHz: 500,
        activeStage: 2,
        stages: [800, 1600, 3200].map((dpi, i) => ({ stage: i + 1, dpi, color: '#ffffff' })),
      },
    });
    const { api } = fakeApi([mouseSnap()], {
      setPerformance: vi.fn(async (): Promise<Result<WriteOutcome>> => ({ ok: true, value: { message: 'Desempenho aplicado e gravado no mouse', snapshot: reread } })),
    });
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Desempenho');
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar estágio' }));
    fireEvent.change(screen.getByLabelText('DPI do estágio 3'), { target: { value: '3200' } });
    fireEvent.change(screen.getByLabelText('Polling rate'), { target: { value: '500' } });
    fireEvent.click(screen.getByLabelText(/Gravar no mouse/));
    fireEvent.click(applyButton());
    await screen.findByText('Desempenho aplicado e gravado no mouse');
    expect(api.setPerformance).toHaveBeenCalledWith('haste2:dongle', { stages: [800, 1600, 3200], activeStage: 2, pollingHz: 500, save: true });
    expect((screen.getByLabelText('Polling rate') as HTMLSelectElement).value).toBe('500');
    expect(screen.getAllByText(/1600 DPI \(estágio 2\)/).length).toBeGreaterThan(0);
  });
});

describe('Botões e macros (5.5)', () => {
  it('voltar → F13 gera o arquivo de remapeamento', async () => {
    const { api } = fakeApi([mouseSnap()]);
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Botões e macros');
    fireEvent.change(screen.getByLabelText('Ação do botão Voltar'), { target: { value: 'key' } });
    fireEvent.change(screen.getByLabelText('Tecla do botão back'), { target: { value: 'F13' } });
    fireEvent.click(applyButton());
    await screen.findByText('Botões aplicados');
    expect(api.applyRemap).toHaveBeenCalledWith('haste2:dongle', {
      file: { save: false, profile: 1, bindings: { back: { type: 'key', key: 'F13' } }, macros: {} },
      allowLeftClick: false,
    });
  });

  it('alterar o clique esquerdo exige confirmação explícita', async () => {
    const { api } = fakeApi([mouseSnap()]);
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Botões e macros');
    fireEvent.change(screen.getByLabelText('Ação do botão Esquerdo'), { target: { value: 'disabled' } });
    expect(applyButton()).toHaveProperty('disabled', true);
    fireEvent.click(applyButton());
    expect(api.applyRemap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Entendo que alterar o clique esquerdo/));
    fireEvent.click(applyButton());
    await waitFor(() => expect(api.applyRemap).toHaveBeenCalledWith('haste2:dongle', expect.objectContaining({ allowLeftClick: true })));
  });

  it('macro acima do limite mostra o limite e não envia', async () => {
    const { api } = fakeApi([mouseSnap('dongle', { limits: { ...mouseSnap().limits!, macroActions: 3 } })]);
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Botões e macros');
    fireEvent.change(screen.getByLabelText('Ação do botão Avançar'), { target: { value: 'macro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar passo' }));
    expect(screen.getByTestId('macro-count-forward').textContent).toBe('4 de 3 ações');
    expect(screen.getByText('a macro tem 4 ações; o limite do mouse é 3')).toBeTruthy();
    expect(applyButton()).toHaveProperty('disabled', true);
    fireEvent.click(applyButton());
    expect(api.applyRemap).not.toHaveBeenCalled();
  });
});

describe('Manutenção (5.6)', () => {
  it('nada é enviado sem confirmar; o reset de fábrica avisa o que será apagado', async () => {
    const { api } = fakeApi([mouseSnap()]);
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    tab('Manutenção');
    fireEvent.click(screen.getByRole('button', { name: 'Reset de fábrica' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('DPI, iluminação e botões serão apagados');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(api.reset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset de fábrica' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset de fábrica' }));
    await waitFor(() => expect(api.reset).toHaveBeenCalledWith('haste2:dongle', { kind: 'factory', confirmed: true }));
  });

  it('teclado: restaurar iluminação com confirmação; mouse pelo cabo: restaurar botões desabilitado', async () => {
    const { api } = fakeApi([kbSnap(), mouseSnap('wired')]);
    renderApp(api);
    await open(/Abrir HyperX Alloy MKW100/);
    tab('Manutenção');
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar iluminação de fábrica' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restaurar iluminação de fábrica' }));
    await waitFor(() => expect(api.reset).toHaveBeenCalledWith('mkw100:wired', { kind: 'lighting', confirmed: true }));
    fireEvent.click(screen.getByRole('button', { name: /^Mouse/ }));
    tab('Manutenção');
    expect(screen.getByRole('button', { name: 'Restaurar botões e macros' })).toHaveProperty('disabled', true);
  });
});

describe('Retorno das operações (5.7)', () => {
  it('timeout: erro com a dica do NGENUITY; os valores mostrados continuam os últimos lidos', async () => {
    const { api } = fakeApi([mouseSnap()], {
      applyLighting: vi.fn(async (): Promise<Result<WriteOutcome>> => ({
        ok: false,
        error: { code: 'TIMEOUT', message: 'mouse não confirmou 0x44/3 em 1000 ms', hint: 'se o HyperX NGENUITY (ou o NGenuity2Helper.exe) estiver aberto, feche-o e tente de novo' },
      })),
    });
    renderApp(api);
    await open(/Abrir HyperX Pulsefire/);
    fireEvent.click(applyButton());
    const alert = await screen.findByText('mouse não confirmou 0x44/3 em 1000 ms');
    expect(alert.parentElement!.textContent).toContain('NGenuity2Helper.exe');
    expect(screen.getByTestId('battery').textContent).toContain('55%');
  });

  it('clique repetido durante uma escrita não inicia a segunda', async () => {
    let release!: (r: Result<WriteOutcome>) => void;
    const { api } = fakeApi([kbSnap()], { applyLighting: vi.fn(() => new Promise<Result<WriteOutcome>>((r) => (release = r))) });
    renderApp(api);
    await open(/Abrir HyperX Alloy MKW100/);
    fireEvent.click(applyButton());
    fireEvent.click(applyButton());
    expect(await screen.findByText('Aplicando a iluminação…')).toBeTruthy();
    expect(applyButton()).toHaveProperty('disabled', true);
    expect(api.applyLighting).toHaveBeenCalledTimes(1);
    await act(async () => release({ ok: true, value: { message: 'Iluminação aplicada (solid)' } }));
    expect(await screen.findByText('Iluminação aplicada (solid)')).toBeTruthy();
    expect(applyButton()).toHaveProperty('disabled', false);
  });

  it('falha de leitura: mostra o motivo e "tentar de novo" relê o periférico', async () => {
    const failed = kbSnap({ status: 'no-response', detail: 'teclado não confirmou o comando 0x5', hint: 'feche o NGENUITY' });
    const { api } = fakeApi([failed], {
      refresh: vi.fn(async () => ({ ok: true as const, value: kbSnap() })),
    });
    renderApp(api);
    await open(/Abrir HyperX Alloy MKW100/);
    const problem = screen.getByTestId('status-problem');
    expect(problem.textContent).toContain('feche o NGENUITY');
    fireEvent.click(within(problem).getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Estado atualizado');
    expect(api.refresh).toHaveBeenCalledWith('mkw100:wired');
    expect(screen.queryByTestId('status-problem')).toBeNull();
  });

  it('NGENUITY em execução: aviso permanente', async () => {
    const { api, emit } = fakeApi([kbSnap()]);
    renderApp(api);
    await screen.findAllByRole('button', { name: /^Abrir / });
    act(() => emit({ type: 'ngenuity-running', running: true, processes: ['NGenuity2Helper.exe'] }));
    expect((await screen.findByTestId('ngenuity-banner')).textContent).toContain('NGenuity2Helper.exe');
    act(() => emit({ type: 'ngenuity-running', running: false, processes: [] }));
    expect(screen.queryByTestId('ngenuity-banner')).toBeNull();
  });
});
