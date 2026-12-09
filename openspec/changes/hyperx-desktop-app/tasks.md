# Tasks

## 1. Estrutura e dependências

- [x] 1.1 Adicionar `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `electron-builder`, `@types/react`, `@types/react-dom`, `@testing-library/react`, `jsdom` (dev) e `react`, `react-dom`; verificar que `npm ci` instala sem erros
- [x] 1.2 Criar `src/app/{main,preload,renderer,shared}`, `electron.vite.config.ts`, `tsconfig.app.node.json` e `tsconfig.app.web.json`, e excluir `src/app` do `tsconfig.json` da CLI; verificar que `npm run build` (CLI) e `npm test` continuam passando
- [x] 1.3 Scripts `app:dev`, `app:build`, `app:dist`; verificar que `npm run app:dev` abre uma janela vazia com o renderer React carregado

## 2. Estado dos periféricos (serviços)

- [x] 2.1 Mover `TIMEOUT_HINT` para `src/errors.ts` (função que completa a dica de um `HxError`) e usá-la na CLI; verificar que o teste de dica no timeout da CLI continua passando
- [x] 2.2 Implementar `getDeviceState(ctx)` → `DeviceSnapshot` (situação, firmware, bateria e desempenho no mouse; layout e última iluminação no teclado; capacidades disponíveis e desabilitadas com motivo, inclusive botões/macros pelo cabo), só com comandos de leitura; testes com `MockTransport` cobrindo mouse no dongle, mouse no cabo, mouse indisponível, teclado e falha por timeout, verificando que nenhuma escrita é enviada

## 3. Monitor de conexão e fila

- [x] 3.1 Implementar `DeviceQueue` (mutex por id, rejeita pendentes com `NOT_FOUND` ao desconectar); testes de serialização e de descarte
- [x] 3.2 Implementar `DeviceMonitor` (enumeração a cada 1 s, diff de ids, eventos `attached`/`detached`) com relógio e enumeração injetáveis; testes: cabo do mouse conectado, teclado desconectado, dispositivo não suportado ignorado, detecção em ≤ 3 ticks
- [x] 3.3 Acrescentar ao monitor a verificação do dongle (5 s indisponível / 60 s disponível), a bateria periódica (60 s) e os intervalos maiores com o NGENUITY em execução, tudo pela fila; testes de transição disponível ↔ indisponível e de atualização da bateria
- [x] 3.4 Detector do NGENUITY (`tasklist`, 10 s) com parser testado contra saídas de exemplo (`NGenuity2.exe`, `NGenuity2Helper.exe`, nenhum processo)

## 4. Processo principal, IPC e preload

- [x] 4.1 Definir os tipos do IPC em `src/app/shared/ipc.ts` (chamadas, eventos, erro `{code,message,hint}`) e os handlers no main (`listDevices`, `refresh`, `applyLighting`, `setPerformance`, `applyRemap`, `reset`, `getSettings`, `setSettings`) validando a entrada com zod antes de abrir o dispositivo; testes dos handlers como funções puras (entrada inválida não chama serviço; erro vira `{code,message,hint}`)
- [ ] 4.2 Preload com `contextBridge` expondo `window.hyperx` (`contextIsolation`, `sandbox`, sem `nodeIntegration`); verificar em `app:dev` que `window.require` é indefinido e `window.hyperx.listDevices()` retorna os periféricos conectados
- [ ] 4.3 Ligar o monitor ao IPC (eventos `device-attached`, `device-detached`, `device-updated`, `ngenuity-running`) e buscar o `DeviceSnapshot` a cada conexão; verificar em `app:dev` que conectar e desconectar o mouse atualiza a lista em até 3 s

## 5. Interface

- [x] 5.1 Tela Início com cartões por periférico (modelo, conexão, situação, bateria) e estado vazio; testes de componente para "teclado e mouse conectados" e "nada conectado"
- [x] 5.2 Seções por capacidade a partir do `DeviceSnapshot` (controles ausentes ou desabilitados com motivo); testes: teclado sem DPI/botões, mouse no cabo com botões desabilitados, mouse indisponível com escrita desabilitada
- [ ] 5.3 Iluminação (cor com seletor e `#RRGGBB`, efeito da lista do modelo, brilho, velocidade e direção no teclado, "gravar no mouse"); testes de validação e de lista de efeitos por modelo; verificar no hardware a cor do teclado e do mouse
- [x] 5.4 Desempenho do mouse (1–5 estágios, estágio ativo, polling, gravar) com validação de faixa e releitura após aplicar; testes de validação (30000 DPI desabilita aplicar)
- [x] 5.5 Botões e macros (ação por botão, editor de macro, confirmação do clique esquerdo, limite de ações) gerando `RemapFile` validado; testes de geração do arquivo, de confirmação e de limite
- [x] 5.6 Manutenção (restaurar botões, reset de fábrica do mouse, restaurar iluminação do teclado) com diálogos de confirmação; testes de que nada é chamado sem confirmar
- [x] 5.7 Retorno das operações (andamento, bloqueio por periférico, confirmação, erro com dica do NGENUITY, botão "tentar de novo" em falha de leitura); testes de componente para sucesso, timeout e clique repetido

## 6. Shell do app

- [ ] 6.1 Bandeja (Abrir, bateria, Sair), fechar janela → ocultar, `before-quit` parando monitor e filas; verificar manualmente fechar, reabrir e sair
- [ ] 6.2 Notificações de conexão, desconexão e bateria ≤ 15 % com histerese; teste unitário da histerese e verificação manual das notificações
- [ ] 6.3 Instância única e opção "iniciar com o Windows" (`--hidden`) na tela Configurações; verificar abrindo duas vezes e reiniciando o Windows com a opção ligada
- [ ] 6.4 Aviso permanente quando o NGENUITY estiver em execução; verificar abrindo e fechando o NGENUITY com o app aberto

## 7. Build e documentação

- [ ] 7.1 Configurar electron-builder (NSIS x64, ícone, `asarUnpack` do `node-hid`, atalho e desinstalador); verificar que `npm run app:dist` gera o `Setup.exe`
- [ ] 7.2 Instalar o `Setup.exe` numa máquina/conta sem Node.js e verificar detecção dos periféricos, bateria e uma cor aplicada; desinstalar e verificar remoção do atalho e da entrada de inicialização
- [x] 7.3 README (seção do app: instalar, uso, bandeja, convivência com NGENUITY/CLI, aviso do SmartScreen) e `docs/app-test.md` com o checklist manual derivado das specs; verificar que os comandos documentados funcionam como descrito

## 8. Integração

- [ ] 8.1 Executar `docs/app-test.md` no Windows com MKW100 e Haste 2 (cabo e dongle) e registrar os resultados; verificar também que a CLI funciona com o app aberto e ocioso
- [x] 8.2 Rodar `openspec validate hyperx-desktop-app --strict`, `npm run build`, `npm test` e `npm run app:build` sem erros

## Workflow follow-up

- Arquivar a change com `/opsx:archive` depois da revisão.
