## Why

Hoje o `hyperx-ctl` só tem CLI: para ver a bateria do mouse ou trocar a cor é preciso abrir um terminal e lembrar comandos e ids (`haste2:dongle`, `haste2:wired`, `mkw100`). Queremos um app de desktop para Windows, construído com Electron, que substitua a parte visual do NGENUITY. Ele deve perceber sozinho quando o mouse e o teclado são conectados, mostrar o estado atual de cada um e oferecer só os controles que cada periférico realmente aceita.

## What Changes

- Novo app de desktop **Electron** para Windows (React + Vite no renderer), que reaproveita os módulos de protocolo e os serviços existentes (`src/services`, `src/devices`) no processo principal, sem chamar a CLI.
- **Monitoramento de conexão USB**: o app detecta, enquanto está aberto ou na bandeja, quando o Alloy MKW100 ou o Pulsefire Haste 2 Wireless (cabo ou dongle) é conectado ou desconectado. Também detecta quando o mouse do dongle acorda ou dorme. Avisa por notificação do Windows e atualiza a interface.
- **Leitura do estado atual** a cada conexão e sob demanda:
  - Mouse: conexão, firmware, bateria (nível e carga), estágios de DPI com cores, estágio ativo e polling.
  - Teclado: firmware, layout e a última iluminação aplicada. O teclado não informa a iluminação, então ela é mostrada como "última aplicada".
  - Nada é escrito automaticamente ao conectar.
- **Interfaces por periférico**, mostrando só o que cada um suporta (a partir das capacidades do descritor e do modo de conexão):
  - **Mouse:** cor, efeito (solid, breathing, cycle) e brilho; estágios de DPI, estágio ativo e polling; bateria; botões e macros (só pelo dongle; pelo cabo o controle aparece desabilitado com a explicação); restaurar botões; reset de fábrica com confirmação.
  - **Teclado:** cor, efeito (breathing, cycle, solid, wave, stacking), brilho, velocidade e direção da wave; restaurar iluminação de fábrica. Remapeamento aparece como não suportado.
- **Comportamento de app de bandeja**: fechar a janela minimiza para a bandeja; ícone com menu (abrir, bateria do mouse, sair); opção de iniciar com o Windows; instância única.
- **Build**: instalador **NSIS** (`Setup.exe`) para Windows x64 via electron-builder, com o binário nativo do `node-hid` empacotado.
- A CLI continua funcionando como está.

## Capabilities

### New Capabilities
- `device-monitoring`: detecção de conexão e desconexão dos periféricos suportados (inclusive mouse do dongle acordando ou dormindo), leitura do estado atual de cada um e atualização periódica do estado que muda sozinho (bateria, conexão do dongle).
- `peripheral-control-ui`: interface gráfica por periférico que mostra o estado e só os controles suportados pelo modelo e pelo modo de conexão, valida a entrada antes de enviar e mostra o resultado ou o erro de cada operação.
- `desktop-app`: shell do app de desktop no Windows: janela, bandeja e notificações, iniciar com o Windows, instância única, convivência com o NGENUITY e a CLI, e o instalador.

### Modified Capabilities
- (nenhuma — o app usa os requisitos de `device-discovery`, `rgb-lighting`, `mouse-performance`, `mouse-battery` e `input-remapping` como estão)

## Impact

- **Código novo**: `src/app/` (processo principal, preload e renderer React), configuração do electron-vite e do electron-builder. Os serviços existentes ganham no máximo ajustes internos para serem chamados pelo app (ex.: expor leitura de estado sem formatar texto).
- **Dependências novas** (dev, exceto quando indicado): `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `react` e `react-dom` (runtime do renderer), `electron-builder`, `@types/react`. O `node-hid` passa a ser carregado também pelo Electron.
- **Build**: novos scripts `app:dev`, `app:build` e `app:dist`. O build da CLI (`tsc`) continua separado.
- **Sistema**: o app abre o dispositivo só durante cada leitura ou escrita, como a CLI. Se o NGENUITY estiver aberto, as operações podem dar timeout, e a interface mostra a mesma dica da CLI.
- **Premissas**:
  - A detecção de conexão usa nova enumeração HID periódica, porque o `node-hid` não emite eventos de conexão. O intervalo é definido no design.
  - A iluminação mostrada é a última aplicada pelo app ou pela CLI (estado compartilhado), porque os dispositivos não a informam.
