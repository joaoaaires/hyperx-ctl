## Why

O HyperX NGENUITY (instalador `refs/HyperX_NGENUITY_Installer_2.39.0.0.exe`) é o único software oficial que configura o teclado **HyperX Alloy MKW100** e o mouse **HyperX Pulsefire Haste 2 Wireless (PF009)**, mas não recebe mais atualizações e apresenta problemas de compatibilidade e de driver no Windows. Precisamos entender, por engenharia reversa, como o NGENUITY conversa com esses periféricos via USB HID e construir uma ferramenta própria, leve e mantida por nós, que substitua as funções que usamos.

## What Changes

- Engenharia reversa do NGENUITY 2.39: extrair o bundle MSIX do instalador .NET, descompilar os assemblies .NET responsáveis pelos dispositivos e capturar o tráfego USB real (USBPcap/Wireshark) para documentar o protocolo HID de cada periférico.
- Documentação do protocolo em `docs/protocol/` (um arquivo por dispositivo: VID/PID, interfaces HID, formato dos relatórios, comandos, checksums, sequências de commit/save).
- Nova ferramenta Node.js/TypeScript para **Windows**, baseada em `node-hid`, com CLI que:
  - detecta os dois dispositivos (incluindo o mouse via dongle 2.4 GHz e via cabo);
  - configura iluminação RGB do teclado e do mouse;
  - configura estágios de DPI e polling rate do mouse;
  - lê o nível e o estado de carga da bateria do mouse;
  - remapeia botões do mouse e grava macros na memória onboard dele (o teclado não tem remapeamento).
- Camada de segurança: modo somente leitura/probe, `--dry-run` que mostra os bytes sem enviar, e validação de todos os valores antes de escrever no dispositivo.
- Fora de escopo nesta mudança: atualização de firmware (o NGENUITY inclui um `FWUpdater.dll` para o Haste 2, que não será usado), suporte a macOS/Linux, GUI, e outros dispositivos HyperX (headsets, DuoCast etc.).

## Capabilities

### New Capabilities
- `device-discovery`: enumeração e identificação dos periféricos suportados (VID/PID, interface HID de controle, modo com fio vs. dongle sem fio), e a camada de transporte HID segura (timeouts, acesso exclusivo, dry-run).
- `rgb-lighting`: configuração de cor, efeito, brilho e velocidade da iluminação do Alloy MKW100 e do Pulsefire Haste 2 Wireless.
- `mouse-performance`: leitura e escrita de estágios de DPI, estágio ativo e polling rate do Pulsefire Haste 2 Wireless.
- `mouse-battery`: leitura do nível de bateria e do estado de carga do Pulsefire Haste 2 Wireless.
- `input-remapping`: remapeamento de botões e gravação de macros na memória onboard do Haste 2; no MKW100, reportado como não suportado.
- `cli`: interface de linha de comando que expõe as capacidades acima, com saída legível e JSON, códigos de saída e mensagens de erro consistentes.

### Modified Capabilities
- (nenhuma — não há specs existentes no projeto)

## Impact

- **Código novo**: projeto Node.js/TypeScript na raiz (`src/`, `docs/protocol/`, `tools/` para scripts de RE). Nenhum código existente é afetado.
- **Dependências**: `node-hid` (binário nativo, requer Node LTS no Windows x64), `commander` (CLI), `zod` (validação), `vitest` (testes). Ferramentas externas só para RE: ILSpy/dnSpyEx, 7-Zip, USBPcap + Wireshark.
- **Sistema**: roda no Windows; o NGENUITY deve estar fechado durante o uso (conflito de acesso ao dispositivo HID). Escritas incorretas podem deixar o dispositivo em estado inconsistente — mitigado com dry-run, validação e comando de restauração de padrões.
- **Legal/ético**: engenharia reversa para interoperabilidade com hardware próprio; nenhum binário, asset ou código proprietário do NGENUITY será redistribuído no repositório (`refs/` e saídas de descompilação ficam fora do controle de versão).
- **Premissas**: o conjunto exato de funções suportadas por cada dispositivo (ex.: macros onboard no MKW100, efeitos de iluminação do mouse) será confirmado pela engenharia reversa; funções que o hardware não suportar serão reportadas como "não suportado" em vez de implementadas. Confirmado em hardware: o MKW100 não aceita remapeamento nem macros por esta ferramenta.
