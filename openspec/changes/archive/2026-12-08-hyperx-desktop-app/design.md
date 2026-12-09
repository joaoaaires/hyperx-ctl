## Context

- O projeto é TypeScript ESM (`"type": "module"`, Node ≥ 22). A lógica de dispositivo já está separada em `src/devices` (protocolo puro, descoberta via `node-hid`) e `src/services` (funções `getBattery`, `getPerformance`, `setPerformance`, `applyLighting`, `applyRemap`, `resetDefaults`, `probe`, todas recebendo um `ServiceContext` que abre o dispositivo só durante a operação).
- A CLI (`src/cli`) é apenas uma camada sobre esses serviços. O app de desktop será outra camada, sem passar pela CLI.
- O teclado não informa a iluminação; a CLI guarda a última aplicada em `%APPDATA%\hyperx-ctl\state.json` (`fileStateStore`).
- Restrições conhecidas do hardware (ver `docs/hardware-test.md`): remap/macros do mouse só pelo dongle; com o NGENUITY aberto as operações podem dar timeout; o dongle fica "indisponível" quando o mouse dorme ou está no cabo.
- Requisitos em `specs/device-monitoring`, `specs/peripheral-control-ui` e `specs/desktop-app`.

## Goals / Non-Goals

**Goals:**
- Reaproveitar os serviços existentes sem duplicar protocolo; o app só acrescenta monitoramento, orquestração e UI.
- Todo acesso HID fica no processo principal; o renderer não tem acesso a Node nem a `node-hid`.
- Nunca dois acessos simultâneos ao mesmo periférico (monitoramento, leitura e escrita passam pela mesma fila).
- Serviços e monitor testáveis com `MockTransport` e enumeração falsa, sem Electron.

**Non-Goals:**
- Perfis nomeados ou reaplicar configuração automaticamente ao conectar (decisão do usuário: só detectar e mostrar).
- Atualização automática do app, assinatura de código, macOS/Linux.
- Ler a iluminação real dos dispositivos (o protocolo não oferece).
- Substituir a CLI.

## Decisions

### 1. Stack: Electron + electron-vite + React
- `electron-vite` compila os três alvos (main, preload, renderer) com um só config e oferece dev server com HMR para o renderer. React + TypeScript no renderer.
- **Alternativas**: Electron Forge + webpack (mais configuração, build mais lento); Tauri (exigiria reescrever o acesso HID em Rust ou um sidecar Node — descartado).
- O app fica em `src/app/{main,preload,renderer}`; o `tsconfig.json` atual (CLI) passa a excluir `src/app`, e o app tem tsconfigs próprios (`tsconfig.app.node.json` para main/preload, `tsconfig.app.web.json` para o renderer com `lib: DOM` e `jsx: react-jsx`).

### 2. Processo principal usa os serviços diretamente
- O main cria um `ServiceContext` por operação (como `context()` na CLI) com `openDevice`, `fileStateStore()` e timeout padrão de 1000 ms. Assim a iluminação "última aplicada" é compartilhada com a CLI.
- Os serviços já retornam objetos (`BatteryView`, `PerformanceView`, `LightingResult`…); o app os envia ao renderer como estão. Ajuste esperado: um `getDeviceState(ctx)` que agrega `probe` + bateria + desempenho (mouse) ou info + estado salvo (teclado) numa estrutura `DeviceSnapshot`.
- **Alternativa**: executar a CLI com `--json` como subprocesso — descartada (latência, parsing de stderr, um Node a mais por operação).

### 3. Detecção de conexão por enumeração periódica
- `node-hid` não emite eventos de conexão. O monitor chama `enumerateHid()` a cada **1 s**, aplica `discover()` e compara o conjunto de ids (`mkw100:wired`, `haste2:wired`, `haste2:dongle`) com o anterior, emitindo `attached`/`detached`. Enumerar não abre dispositivos, então não interfere com o NGENUITY nem com a CLI. Isso cumpre o limite de 3 s da spec com folga.
- **Alternativas**: pacote `usb` (`usb.on('attach')`) — usa libusb, cujo hotplug no Windows é limitado, e acrescenta outro addon nativo; `WM_DEVICECHANGE` via janela oculta — exige addon ou ponte nativa. Ambos ficam como evolução se o custo de 1 enumeração/s se mostrar relevante.

### 4. Disponibilidade do dongle e atualização periódica
- Com o dongle presente, o monitor consulta a conexão do mouse (`probe`, que só lê) a cada **5 s** enquanto o mouse estiver indisponível, e a cada **60 s** quando disponível (junto com a bateria). Mouse pelo cabo: bateria a cada 60 s.
- Transições disponível ↔ indisponível geram eventos como os de conexão.
- O intervalo aumenta para 30 s / 120 s enquanto o NGENUITY estiver em execução, para reduzir disputa.

### 5. Fila por periférico
- Um `DeviceQueue` (mutex por id) serializa toda operação (leituras do monitor, leituras manuais, escritas). Escritas não são descartadas nem fundidas; a UI desabilita "aplicar" enquanto há operação pendente naquele periférico (spec "Cliques repetidos").
- Ao desconectar, operações pendentes daquele id falham com `NOT_FOUND` e a fila é descartada.

### 6. IPC tipado e seguro
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` no renderer. O preload expõe via `contextBridge` um objeto `hyperx` com funções e uma assinatura de eventos:
  - `listDevices()`, `refresh(id)`, `applyLighting(id, req)`, `setPerformance(id, req)`, `applyRemap(id, file, opts)`, `reset(id, opts)`, `getSettings()`, `setSettings(s)`.
  - `onEvent(cb)` com `device-attached`, `device-detached`, `device-updated`, `ngenuity-running`.
- Tipos compartilhados em `src/app/shared/ipc.ts`. O main valida a entrada de cada chamada (zod, reaproveitando `RemapFileSchema` e as validações dos serviços) antes de abrir qualquer dispositivo.
- Erros cruzam o IPC como `{ code, message, hint }` (mesma forma do `--json` da CLI); a dica de timeout do NGENUITY é aplicada no main, não só na CLI (mover `TIMEOUT_HINT` para `src/errors.ts`).

### 7. Interface (renderer)
- Telas: **Início** (cartões por periférico conectado), **Mouse** (abas Iluminação, Desempenho, Botões e macros, Manutenção) e **Teclado** (Iluminação, Manutenção), **Configurações** (iniciar com o Windows).
- As abas e controles vêm de uma tabela derivada do descritor (`capabilities`, `kind`, `connection`) enviada pelo main no `DeviceSnapshot`, para que a regra "pelo cabo não há botões" viva no main e não seja duplicada na UI.
- Editor de botões: um seletor de ação por botão (`left, right, middle, back, forward, dpi`) e editor de macro (passos tap/down/up/delay). O resultado é um `RemapFile` validado por `parseRemap` + `compileMouse` antes de aplicar.
- Estado global simples com `useReducer` + contexto; sem biblioteca de estado.

### 8. Bandeja, notificações, instância única, início com o Windows
- `Tray` com menu (Abrir, bateria, Sair) reconstruído a cada `device-updated`. Fechar a janela chama `hide()`; `before-quit` libera filas e para o monitor.
- `Notification` do Electron para conexão, desconexão e bateria ≤ 15 % (com histerese, ver spec).
- `app.requestSingleInstanceLock()`; o segundo processo dispara `second-instance` e encerra.
- `app.setLoginItemSettings({ openAtLogin, args: ['--hidden'] })`; com `--hidden` a janela não é mostrada na inicialização.
- NGENUITY: `tasklist /FO CSV /NH` a cada 10 s procurando `NGenuity2*.exe`.

### 9. Empacotamento
- `electron-builder` com alvo `nsis` x64, `appId` próprio, ícone em `build/icon.ico`. `node-hid` v3 usa N-API com binários pré-compilados, então não precisa de rebuild para o ABI do Electron; o `.node` vai em `asarUnpack`.
- Scripts: `app:dev` (electron-vite dev), `app:build` (electron-vite build), `app:dist` (build + electron-builder). O `build`/`test` da CLI continuam iguais.

### 10. Testes
- Monitor e fila: vitest com enumeração falsa (lista mutável) e `MockTransport`, verificando eventos de conexão/desconexão, transição do dongle e serialização.
- Handlers de IPC: testados como funções puras (entrada → serviço chamado / erro), sem Electron.
- Renderer: testes de componentes com `@testing-library/react` + `jsdom` para a regra de controles por capacidade e validação de formulários.
- Checklist manual em `docs/app-test.md` (instalar, hotplug, bandeja, iniciar com o Windows).

## Risks / Trade-offs

- [Enumeração a cada 1 s gasta CPU] → `devicesAsync` é barato (<10 ms); medir e, se necessário, subir para 2 s (ainda dentro dos 3 s da spec).
- [Consultas periódicas ao dongle disputam com o NGENUITY e com a CLI] → tudo pela fila, dispositivo aberto só durante a consulta, intervalos maiores quando o NGENUITY estiver aberto.
- [Iluminação "última aplicada" pode estar errada se outro programa mudou] → rotular claramente na UI como "última aplicada por esta ferramenta".
- [`node-hid` em Electron + asar] → `asarUnpack` do binário; validar no primeiro `app:dist` em máquina limpa (sem Node).
- [Mudança na estrutura do TypeScript (dois alvos)] → o build da CLI exclui `src/app`, testado no CI local (`npm run build && npm test`).
- [Instalador não assinado gera aviso do SmartScreen] → documentar no README; assinatura fica fora do escopo.

## Migration Plan

Sem migração de dados: o app usa o mesmo `state.json` da CLI. Distribuição pelo `Setup.exe` gerado por `npm run app:dist`. Rollback: desinstalar pelo Windows; a CLI continua funcionando independentemente.
