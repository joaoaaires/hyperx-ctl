## Context

- O projeto hoje contém apenas `refs/HyperX_NGENUITY_Installer_2.39.0.0.exe` (≈435 MB). Inspeção inicial: é um executável **.NET (PE32, Mono/.Net assembly)** que embute um bundle **MSIX** (`Setup_2.39.0.0_x64.msix` + pacotes de escala), além de assets nativos por dispositivo (ex.: `Assets/Native/PulsefireHaste2CoreWireless/FWUpdater.dll`, DLLs de áudio DTS, DuoCast). Os identificadores `03F0xxxx` indicam o VID da HP (`0x03F0`), usado pela HyperX após a aquisição; dispositivos mais antigos usam o VID Kingston (`0x0951`).
- Como o app principal é .NET, a lógica de protocolo deve estar em assemblies gerenciados descompiláveis — o caminho mais barato para entender os comandos.
- A máquina de desenvolvimento atual é macOS; o alvo de execução é **Windows**. Extração e descompilação podem ser feitas no Mac; captura USB e testes com hardware só no Windows.
- Requisitos: ver `specs/*/spec.md`. Motivação: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**
- Um processo de engenharia reversa reprodutível (scripts em `tools/`) que leva do `.exe` ao protocolo documentado em `docs/protocol/`.
- Separar **codificação de protocolo** (funções puras, testáveis sem hardware) do **transporte HID** (único ponto que toca o dispositivo).
- Facilitar adicionar outro dispositivo HyperX depois, criando apenas um novo módulo de protocolo.

**Non-Goals:**
- Atualização de firmware, acesso a bootloader ou qualquer comando de escrita em flash fora das áreas de configuração.
- Reimplementar efeitos animados em software (só efeitos nativos de firmware).
- Daemon em segundo plano, tray icon ou GUI nesta mudança.
- Executável único empacotado (Node SEA/pkg com addon nativo) — fica para depois.

## Decisions

### 1. Engenharia reversa: estática primeiro, dinâmica para confirmar
- **Estática**: extrair o recurso MSIX do instalador (é um ZIP embutido; extrair com `7z`/`unzip` ou exportando recursos via ILSpy), descompactar o MSIX (também ZIP), localizar os assemblies que referenciam os nomes/PIDs dos dispositivos e descompilar com `ilspycmd` (ILSpy CLI, roda no macOS via .NET SDK). Procurar: tabelas VID/PID, classes por dispositivo, montagem de buffers (`byte[]` com tamanho de relatório fixo), checksums, comandos de "save/apply".
- **Dinâmica**: no Windows, capturar com **USBPcap + Wireshark** enquanto se altera cada configuração no NGENUITY, uma por vez, e diferenciar capturas para isolar bytes. Confirma o que a leitura estática sugere e revela sequências de timing.
- **Por que não só dinâmica**: lenta e não revela limites (faixas de DPI, tamanho máximo de macro). **Por que não só estática**: código ofuscado ou via DLL nativa pode esconder detalhes; a captura é a verdade.
- Saídas da descompilação e do MSIX ficam em `re/` (ignorado pelo git). Só a documentação escrita por nós e fixtures de bytes vão para o repositório.

### 2. Arquitetura em camadas (TypeScript)
```
src/
  transport/      HidTransport (node-hid), DryRunTransport, MockTransport
  devices/
    registry.ts   VID/PID → descritor (modelo, interface vendor, capacidades)
    alloy-mkw100/ protocol.ts (encode/decode puros), index.ts
    pulsefire-haste2-wireless/
  services/       lighting, performance, battery, remapping (usam devices + transport)
  config/         esquemas zod do arquivo de remapeamento/macros
  cli/            comandos commander
```
- Cada módulo de dispositivo exporta um conjunto de **capacidades** (`lighting`, `performance`, `battery`, `remap`, `macros`); serviços checam a capacidade e retornam "não suportado" antes de codificar qualquer byte (atende os cenários de "não suportado").
- **Alternativa considerada**: um único arquivo por dispositivo com I/O misturado — descartada por impedir testes sem hardware.

### 3. Transporte HID
- `node-hid` com abertura por **caminho** (`path`) da interface vendor (filtrar por `usagePage >= 0xFF00` e `interface` documentado), nunca por VID/PID apenas, para não pegar a interface de teclado/mouse.
- O tipo de relatório (output vs. feature report, report ID, tamanho) vem do descritor do dispositivo, definido pela RE.
- Toda escrita é `request → await response (timeout configurável, padrão 1 s) → validar cabeçalho/eco do comando`. Uma operação composta (ex.: gravar estágios de DPI) é codificada inteira primeiro; só então enviada; o comando de commit/save é enviado apenas se todos os passos anteriores confirmarem.
- `DryRunTransport` implementa a mesma interface, imprime hex e retorna respostas sintéticas — garante que o dry-run percorre o mesmo caminho de código.
- **Alternativa**: `usb`/libusb direto — descartada: no Windows exige trocar driver (Zadig), justamente o tipo de problema de driver que queremos evitar. HID usa o driver nativo do Windows.

### 4. Dongle sem fio
- O dongle 2.4 GHz provavelmente encaminha comandos ao mouse (relay) e pode ter comandos próprios (status de conexão). O módulo do Haste 2 trata "com fio" e "dongle" como dois descritores do mesmo modelo, com uma consulta de estado de conexão antes de qualquer escrita (requisito "mouse indisponível").
- Em hardware (fw 1100, 2026-12-08), pelo cabo o mouse aceita leitura, DPI/polling e iluminação, mas responde status de falha aos comandos de botões e macros (`0x20`, `0x22`). Por isso remap e restauração de botões são recusados em `haste2:wired` antes de qualquer byte, com orientação para usar o dongle. O reset de fábrica (`0x10/2`) não é afetado por essa regra.

### 5. Lista de comandos permitidos (allowlist)
- Cada módulo de protocolo declara explicitamente os IDs de comando que podem ser enviados. O transporte recusa qualquer buffer cujo ID de comando não esteja na allowlist. Comandos de firmware/bootloader identificados na RE são documentados mas **nunca** entram na allowlist.

### 6. Validação e arquivo de configuração
- `zod` valida argumentos da CLI e o arquivo de remapeamento/macros (JSON, com JSON Schema gerado a partir do zod para autocompletar no editor). Validação completa antes de qualquer byte (requisito "Definição em arquivo").
- JSON escolhido em vez de YAML para não adicionar dependência; pode ser revisto sem mudar specs.

### 7. Testes
- Unitários (vitest) em `protocol.ts`: dado um parâmetro, o buffer gerado deve ser idêntico ao capturado do NGENUITY (fixtures em `test/fixtures/<device>/*.hex`, extraídas das capturas).
- Serviços testados com `MockTransport` (respostas roteirizadas, timeouts simulados).
- Teste em hardware real: checklist manual em `docs/hardware-test.md`, executado no Windows.

### 8. Runtime
- Node.js 22 LTS (Windows x64), TypeScript compilado com `tsc`, executado como `npx hyperx-ctl ...` ou via `npm link`. `node-hid` tem binários pré-compilados para Windows x64.

## Risks / Trade-offs

- [Escrita errada deixa o dispositivo em estado ruim] → allowlist de comandos, dry-run, validação prévia, comando de restauração de padrões testado primeiro, e nunca tocar firmware.
- [Protocolo do dongle diferente do cabeado] → capturar os dois modos separadamente; descritores distintos.
- [Código do NGENUITY ofuscado ou lógica em DLL nativa] → confiar mais na captura dinâmica; documentar lacunas como "não suportado" em vez de adivinhar.
- [Firmware diferente do usado nas capturas muda o protocolo] → registrar a versão de firmware nas fixtures; ler e exibir versão; avisar quando não reconhecida.
- [Conflito com NGENUITY/HP services segurando o dispositivo] → detectar falha ao abrir e orientar a fechar o NGENUITY (requisito "Dispositivo em uso").
- [Desenvolvimento no macOS, alvo Windows] → código de protocolo e testes rodam em qualquer SO; somente transporte real e checklist de hardware exigem Windows.
- [Questões legais] → RE só para interoperabilidade; não versionar binários, código descompilado nem assets da HyperX.

## Migration Plan

Sem migração: projeto novo. Para usar, o usuário fecha/desinstala o NGENUITY. Rollback: reinstalar o NGENUITY e usar "restaurar padrões" ou o reset de fábrica do dispositivo.

## Open Questions

- VID/PID exatos do MKW100, do Haste 2 cabeado e do dongle — resolvido na fase de RE e registrado em `docs/protocol/`.
- O MKW100 suporta remapeamento/macros onboard? E quais efeitos de luz o Haste 2 suporta? — A spec já cobre ambos os resultados ("não suportado"). **Resolvido (MKW100):** não suportado. Em hardware (fw 2102), o teclado confirma o `0xAB`, mas recusa `0x02`, `0x08` e `0x0C` sem o handshake que o NGENUITY envia depois dele. Por isso as capacidades `remap`/`macros` ficam ausentes no descritor e o `reset` do teclado restaura só a iluminação.
- Faixa/passo exatos de DPI e valores de polling rate suportados em cada modo — preenchidos no descritor do dispositivo.
