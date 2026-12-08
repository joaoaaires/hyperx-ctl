# HyperX Pulsefire Haste 2 Wireless — protocolo "Universal"

Fonte: `MousePulsefireHaste2Wireless.cs`, `MousePulsefireHaste2WirelessGen2.cs`, `HyperXCenter.cs` e
`NGenuity2.Devices.Universals.{Commands,Commons,Models}` (NGenuity2Helper 2.39).

## Identificação

| VID | PID | Interface | Modo |
|---|---|---|---|
| `0x03F0` | `0x0F98` | MI_02 | Dongle 2.4 GHz |
| `0x03F0` | `0x0D97` | MI_02 | Cabo USB |
| `0x03F0` | `0x0199` | MI_01 | **DFU do dongle — nunca escrever** |
| `0x03F0` | `0x0E97` | MI_01 | **DFU do mouse — nunca escrever** |

O NGENUITY escolhe a classe pela versão (bcdDevice): dongle ≤ `0x4104` / cabo ≤ `0x1109` → classe "legada",
acima → `Gen2`. **Ambas usam o mesmo protocolo Universal** descrito aqui; a diferença é só no fluxo da UI.

- Transporte: **output reports** de **64 bytes** (`buf[0]` = report ID = código de requisição). Respostas chegam como **input reports** de 64 bytes na mesma interface.
- `buf[1]` = sub-ID nos bits 0–5; bits 6–7 = tipo de dispositivo (0 = principal; 1–3 = filhos de dongle 3-em-1). Para o Haste 2 sempre 0.
- Intervalo mínimo entre comandos: 16 ms.

## ACK

Cada requisição gera um input report `FF 01 …` com `rsp[14]=reportID`, `rsp[15]=subID`, `rsp[16]=0` sucesso / `1` falha.
O NGENUITY espera até 500 ms e repete até 3× em falha.

## Máscara de perfis (`ApplyProfiles`)

Bytes `[2..3]` em vários comandos (LE16). Bit *n−1* = perfil onboard *n*. **`0x0000` = aplicar só ao estado atual (não persiste)**.
O NGENUITY aplica ao vivo com máscara 0 e grava onboard com a máscara do perfil (perfil 1 → `0x0001`).

## Requisições → respostas

| Req | Sub | Nome | Payload | Resposta |
|---|---|---|---|---|
| `0x10` | 1 | GET_DEVICE_INFO | — | `0x11/1` (ver abaixo) |
| `0x10` | 2 | FACTORY_RESET | — | ACK |
| `0x14` | 2 | GET_RUNNING_PROFILE | — | `0x15/2`: `[3]=perfil` |
| `0x20` | 1 | KEY_ASSIGN_HEADER | `[2..3]` máscara, `[4]` nº páginas, `[5]` camada (1 base, 2 Fn), `[6]` nº entradas | ACK |
| `0x20` | 2 | KEY_ASSIGN_PAGE | `[2]` página, `[4..]` até 15 entradas × 4 bytes | ACK |
| `0x20` | 5 | KEY_ASSIGN_RESET | `[2..3]` máscara, `[4]` 1=apagar MCU | ACK |
| `0x22` | 1 | MACRO_HEADER | `[2..3]` máscara, `[4]` nº macros, `[5]` camada | ACK |
| `0x22` | 2 | MACRO_GROUP | `[2]` idx, `[3]` páginas, `[4]` nº ações, `[5]` group ID, `[6]` botão origem, `[7]` play action, `[8]` repetições | ACK |
| `0x22` | 3 | MACRO_PAGE | `[2]` página, `[4..]` até 15 ações × 4 bytes | ACK |
| `0x22` | 7 | MACRO_RESET | `[2..3]` máscara, `[4]` 1=apagar MCU | ACK |
| `0x32` | 1 | SET_DPI | ver abaixo | ACK |
| `0x32` | 2 | GET_DPI | — | ACK + `0x33/2`: bloco de DPI do SET **sem** a máscara de perfis (`[2]` polling, `[3]` estágios habilitados, `[4]` ativo, `[5 + 5i]` estágios). Não tratado pelo NGENUITY; confirmado em hardware |
| `0x36` | 1 | SET_SENSOR | `[2..3]` máscara, `[4]` snap, `[5]` ângulo, `[6]` tune, `[7]` LOD (0=1 mm, 2=2 mm) | ACK |
| `0x40` | 1 | SET_BRIGHTNESS | `[2..3]` máscara, `[4]` 0–255 | ACK |
| `0x40` | 2 | GET_BRIGHTNESS | `[2]` máscara low | `0x41/2`: `[2]` 0–255 |
| `0x42` | 2 | SET_PRESET_LIGHT | ver abaixo | ACK |
| `0x44` | 2 | DIRECT_LIGHT_PAGE | `[2]` página, `[4+3i..6+3i]` RGB de até 20 LEDs (efêmero, para animação por software) | ACK |
| `0x44` | 3 | FRAME_HEADER | `[2]` nº quadros, `[3..4]` nº páginas total, `[5..6]` máscara | ACK |
| `0x44` | 4 | FRAME_PAGE | `[2..3]` índice da página (LE16), `[4+3i..]` RGB | ACK |
| `0x50` | 1 | SET_BATTERY_ALERT | `[2]` limiar 5–25 %, `[3]` 1=salvar | ACK |
| `0x50` | 2 | GET_BATTERY | — | `0x51/2`: `[2]` nível %, `[3]` carga (0 não, 1 carregando, 2 cheia, outro erro), `[4..5]` temp, `[6..7]` tensão |
| `0x52` | 1 | GET_CONNECTION | — | `0x53/1`: `[2]==0` → **mouse desconectado/dormindo** |

### GET_DEVICE_INFO (`0x11/1`)

`[2..17]` ID único (4×int32), `[35..36]` VID, `[41..42]` PID primário, `[43..44]` versão firmware primária (LE16, hex),
`[45..46]` PID secundário, `[47..48]` versão secundária, `[51]` cor SKU, `[53]` categoria (bit 7 = sem fio), `[54]` nº LEDs.

### Notificações (`0xFB`)

`[1]` sub: `08` DPI trocado (`[2]` estágio), `09` estado de carga, `0A` conexão (`[2]==0` desconectado), `0B` bateria baixa, `1C` polling trocado (`[2]` código).

## DPI e polling (`0x32/1`)

```
[2..3] máscara de perfis   [4] polling   [5] bitmask de estágios habilitados (bit i = estágio i+1)
[6] estágio ativo (0-based)   [7 + 5i] estágio i: LE16 (dpi/50), R, G, B (cor indicadora)
```

**Validado em hardware** (fw 1100 via dongle, 2026-12-08), com escrita seguida de leitura (`0x32/1` → `0x32/2`):

- A resposta `0x33/2` repete byte a byte o bloco enviado a partir de `[4]` do SET.
- O estágio ativo é 0-based: a CLI mandou `--active 2` e o byte lido foi `01`.
- A unidade é `dpi/50`, **sem** o `− 1` que aparecia na análise estática. Os estágios de fábrica são guardados
  como 4/8/16/32/64 (200/400/800/1600/3200 DPI). O usuário confirmou 1600 DPI no estágio ativo, de índice 3.
  Com `− 1`, esse estágio daria 1650.
- O firmware guarda 5 estágios, mas só os habilitados no bitmask `[5]` entram no ciclo. Na fábrica são 4
  (`0x0f`): o 5º estágio (3200, branco) fica guardado mas desabilitado.
- ⚠️ Ainda falta uma captura do NGENUITY (`dpi-400-800-1600-3200`) para confirmar que o próprio NGENUITY grava `dpi/50`.

- DPI: 50–26000 (`MaxDPI = 26000`), passo 50. NGENUITY usa até 5 estágios.
- Polling: `0x08`=1000 Hz, `0x10`=500 Hz, `0x20`=250 Hz, `0x40`=125 Hz (o enum também tem 2/4/8 kHz, **não suportados** neste mouse).

## Iluminação

O mouse tem 1 LED (`LedSequenceNumber = 1`).

- **Ao vivo (efêmero):** `0x44/2` página 0 com RGB em `[4..6]`. O NGENUITY anima efeitos enviando quadros a 20 fps.
  Em hardware (fw 1100, 2026-12-08), um quadro `0x44/2` isolado é sobrescrito pela animação onboard em execução. Por isso a CLI
  aplica cor/efeito ao vivo pelo mesmo upload de quadros abaixo, com máscara 0 (verificado: cor fixa, respiração, ciclo).
- **Persistente (onboard):** quadros pré-calculados (até 120) via `0x44/3` + `0x44/4` (uma página por quadro), finalizados com `0x42/2`:
  `[2..3]` máscara, `[4]` modo `06` (FrameLighting), `[5..6]` intervalo entre quadros em ms (LE16, 50 = 20 fps), `[7]` direção 0, `[8]` 0.
- Modos nativos do `0x42/2` existem no protocolo (`01` sólido, `02` respiração, `03` onda, `04` ciclo), mas o NGENUITY **não os usa** para este mouse ⚠️.
  Implementamos efeitos como quadros: sólido (1 quadro), respiração e ciclo (gerados).
- Brilho: `0x40/1`.

## Botões e remapeamento (`0x20`)

Botões físicos (origem): `01` esquerdo, `02` direito, `04` meio, `08` voltar, `10` avançar, `20` DPI.

Entrada de 4 bytes `[função, origem, destino, extra]`:

| Função | b0 | b2 | b3 |
|---|---|---|---|
| Padrão | `00` | 0 | 0 |
| Mouse | `01` | botão (`01`…`10`); scroll: `01` up / `FF` down | `01` clique, `02` duplo, `03` roda |
| Teclado | `02` | HID usage (página 0x07; modificadores `E0`–`E7`) | 0 |
| Mídia | `03` | consumer usage low | consumer usage high |
| Extra | `04` | `00` desabilitar, `01` DPI+, `02` DPI−, `03` DPI ciclo ↑, `04` ciclo ↓, `05` clutch | 0 |

Sequência: `KEY_ASSIGN_RESET` (máscara, `[4]=0`) → header → páginas (15 entradas/página).

**Só pelo dongle** (fw 1100, 2026-12-08): pelo cabo, o mouse responde ACK com status `1` (falha) a `0x20/5` (qualquer máscara,
com ou sem `[4]=1`) e a `0x22/7`. Leitura, DPI/polling e iluminação funcionam pelo cabo. Pelo dongle a mesma sequência funciona.
A CLI recusa `remap` e `reset` (sem `--factory`) em `haste2:wired` antes de enviar qualquer byte (exit 6).

**Reset em hardware** (fw 1100, 2026-12-08): `KEY_ASSIGN_RESET`/`MACRO_RESET` limpam o perfil onboard, mas os botões em uso
só mudam depois de desligar e ligar o mouse, e com máscara 0 um remap salvo no perfil sobrevive. `[4]=1` com máscara 0 também
não aplica ao vivo. Por isso o `reset` da CLI limpa o perfil e grava explicitamente o mapeamento de fábrica (L, R, M, back,
forward, DPI ciclo) no perfil e ao vivo. Isso aplica na hora e mantém depois de religar.

## Macros (`0x22`)

Ação de 4 bytes: `[0]` código (HID usage / botão / roda), `[1]` gatilho (`0x30` teclado, `0x10` mouse, `0x20` roda) `| 0x80` se pressionado,
`[2..3]` atraso ms LE16. Play action: `0` uma vez, `1` N vezes, `2` alterna contínuo, `3` enquanto pressionado.
A macro é ligada ao botão de origem no próprio `MACRO_GROUP` (não há entrada na key-assign).

Sequência: `MACRO_RESET` → header → para cada macro: group + páginas.

## Proibidos (nunca na allowlist)

- `0xF0` Bootloader (todos os sub-IDs: enter, sync, rom header/body, reset, back-to-app).
- `0x54` WirelessRFDeviceSetting (pareamento, potência TX, sleep) — fora de escopo.
- `0x70` comandos de dongle 3-em-1.
- Qualquer escrita nos PIDs DFU `0x0199` / `0x0E97`.
