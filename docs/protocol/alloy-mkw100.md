# HyperX Alloy MKW100 — protocolo

Fonte: `KeyboardAlloyMKW100.cs`, `CMDKBAlloyMKW100*.cs` (NGenuity2Helper 2.39).

## Identificação

| VID | PID | Interface | Uso |
|---|---|---|---|
| `0x03F0` | `0x0B8F` | MI_00 | Normal (HP VID) |
| `0x0951` | `0x1756` | MI_00 | Normal (Kingston VID, unidades antigas) |
| `0x03F0` | `0x0C8F` | MI_00 | **Modo DFU/upgrade — nunca escrever** |

- Transporte: **feature reports** (`HidD_SetFeature` / `HidD_GetFeature`) de **65 bytes**: `buf[0] = 0` (report ID 0) + 64 bytes.
- O MI_00 é a interface de teclado. No Windows, o hidapi reabre sem direitos de leitura/escrita quando o acesso exclusivo é negado — feature reports continuam funcionando. ⚠️ confirmar no hardware.
- Relatórios de entrada (notificações) começam com `05`: `05 04 <key> <state>` (tecla), `05 07 xx <gameMode>`, `05 08 <level 0-255>` (brilho mudado pelo teclado), `05 AC AC AC` (echo ack).

## Quadro de comando

```
idx: 0    1    2     3..8  9      ...  63   64
     00   04   CMD   00    ARG    ...
```

- `InitCommand(cmd)`: zera o buffer, `[1]=0x04`, `[2]=cmd`.
- **ACK**: após ~7 ms, ler feature report; sucesso se `rsp[2] == cmd && rsp[4] == 0x01`.
- Páginas de dados: buffers de 65 bytes enviados em sequência sem ACK, ~5–50 ms entre eles.
- Página terminadora: zeros com `[63]=0xAA`, `[64]=0x55`.

## Comandos

| CMD | Nome (nosso) | ARG | Uso |
|---|---|---|---|
| `0x02` | END/COMMIT | — | Fecha uma transação; também usado como "begin" em algumas sequências |
| `0x05` | GET_DEVICE_INFO | `[9]=0x02` | Resposta (2ª leitura): `[21]=layout`, `[25]=country code` |
| `0x08` | KEYMATRIX_BEGIN | `[9]=0x0A` (10 páginas) | Remapeamento de teclas |
| `0x0A` | LIGHTING_BEGIN | `[9]=0x0F` (15 páginas) | Efeitos de iluminação nativos |
| `0x0C` | MACRO_BEGIN | `[9..10]=páginas+1` (LE16) | Dados de macro |
| `0x12` | APPLY_KEYMATRIX | — | Aplica/salva key matrix |
| `0x13` | APPLY_MACRO | — | Aplica/salva macros |
| `0xAB` | UNLOCK | — | Precede key matrix e macro; seguido de 1 relatório com payload aleatório ⚠️ |
| `0xE0` | KEEPALIVE | — | Mantém o modo de software; usado também antes de `0x13` |

### Proibidos / não usar

- Qualquer comando no PID `0x0C8F` (DFU).
- Nenhum comando de firmware foi identificado nas classes MKW100; a atualização usa DLLs externas. Allowlist = tabela acima.

## Iluminação nativa (CMD `0x0A`)

Sequência (`CMDKBAlloyMKW100BuiltinEffect.Execute`):

1. `InitCommand(0x0A)`, `[9]=0x0F` → SET_FEATURE, espera 30 ms, verifica ACK.
2. Envia 15 páginas (6 ms entre elas):
   - **P0 breathing**: `[1]=0x01`, cores `[2+3k..4+3k]` k=0..4, `[61]=1` se gradiente, `[63]=brilho`, `[64]=velocidade`
   - **P1 cycle**: `[1]=0x03`, `[62]=0`, `[63]=brilho`, `[64]=velocidade`
   - **P2 solid**: `[1]=0x04`, `[2..4]=R,G,B`, `[63]=brilho`, `[64]=velocidade`
   - **P3 wave**: `[1]=0x05`, `[62]=direção`, `[63]=brilho`, `[64]=velocidade`
   - **P4 stacking**: `[1]=0x08`, cores k=0..5, `[61]=1` se ≥5 cores, `[62]=0 direita / 1 esquerda`, `[63]`, `[64]`
   - **P5–P13 custom (per-key)**: 9 páginas × 16 LEDs; LED *i*: `[1+4j]=0x80`, `[2+4j..4+4j]=R,G,B`, `página = 5 + ledIndex/16`, `j = ledIndex%16`
   - **P14 controle**: `[1]=modo ativo` (`01` breathing, `03` cycle, `04` solid, `05` wave, `08` stacking, `80` custom), `[2]=0x05`, `[63]=0xAA`, `[64]=0x55`
3. `InitCommand(0x02)` → verifica ACK.

Páginas não usadas levam os padrões `[63]=0x05`, `[64]=0x03`.

- **Brilho** (`[63]`): nível 1–5. NGENUITY: `min(5, trunc(pct/100*5 + 1))` → 0–19%→1, 20–39%→2, 40–59%→3, 60–79%→4, ≥80%→5. Não há "desligado" por este caminho.
- **Velocidade** (`[64]`): 1 (lenta) – 5 (rápida).
- **Direção da wave** (`[62]`): ângulo 180°→`0`, 360°→`1`, 270°→`2`, 90°→`3`. Confirmado em hardware (fw 2102, 2026-12-08):
  `0` esquerda→direita, `1` direita→esquerda, `2` baixo→cima, `3` cima→baixo.
- Persistência: o firmware guarda o efeito ativo (não há comando de "salvar" separado). Confirmado em hardware: cor e brilho
  continuam depois de desconectar e reconectar o cabo.

## Key matrix (remapeamento, CMD `0x08`)

Sequência (`CMDKBAlloyMKW100SetKeyMatrix`):

1. `0xAB` + ACK → relatório com payload aleatório → `0x02` + ACK

   ⚠️ **Bloqueado em hardware** (fw 2102, 2026-12-08): sem o relatório aleatório, o teclado confirma o `0xAB`, mas responde
   status `0xff` ao `0x02`, mesmo 200 ms depois. Se esse `0x02` for ignorado, também recusa `0x08` e `0x0C`. O `0x02`
   sozinho, sem transação aberta, também dá `0xff`. Iluminação (`0x0A`…`0x02`) funciona normalmente. É preciso descobrir
   o que o NGENUITY envia nesse passo (código descompilado ou captura `remap-capslock-esc`).
2. `0x08` com `[9]=0x0A`, espera 20 ms, ACK
3. 9 páginas de 16 entradas × 4 bytes (`[1+4j..4+4j]`), entrada = índice `KeyMatrix.Y` da tecla (144 entradas)
4. Página terminadora `AA 55`
5. `0x02` + ACK → `0x12` + ACK

Entrada de 4 bytes (`GetKeyAssignment`):

| Tipo | b0 | b1 | b2 | b3 |
|---|---|---|---|---|
| Padrão (sem remap) | `00` | 0 | 0 | 0 |
| Mouse | `01` | `01` clique / `02` duplo / `03` scroll | botão `01` L, `02` R, `04` M, `08` back, `10` fwd; scroll `01` up / `FF` down | 0 |
| Tecla | `02` | modificadores (bitmask: `01` LCtrl `02` LShift `04` LAlt `08` LWin `10` RCtrl `20` RShift `40` RAlt `80` RWin) | HID usage (página 0x07) | 0 |
| Mídia | `03` | consumer usage low | consumer usage high | 0 |
| Desabilitar | `05` | 0 | 0 | 0 |
| Macro | `06` | índice da macro | `00` uma vez / `02` repetir / `03` repetir enquanto segura | 0 |

Índice `KeyMatrix.Y` por tecla: ver tabela `KEY_MATRIX` em `src/devices/alloy-mkw100/layout.ts` (extraída de `Setup104Keyboard`, 11º argumento de `KeyMap`). O índice de LED é o mesmo valor (9º argumento).

## Macros (CMD `0x0C`)

Blob = cabeçalho de 400 bytes (100 offsets int32 LE, um por macro, a partir de 400) + para cada macro: 8 bytes (`int32 LE = nItens*2`, 4 zeros) + `nItens` × 8 bytes:

```
evento (4 bytes): [0]=0 [1]=0 [2]=código [3]=flags
   teclado: código = HID usage; flags = 0x30 | 0x80 se pressionado
   mouse:   código = 01 L / 02 R / 04 M / 08 back / 10 fwd; flags = 0x10 | 0x80 se pressionado
   roda:    código = 01 up / FF down; flags = 0xA0
atraso (4 bytes): [0..1]=ms até o próximo evento (LE16, 0 vira 100), [2]=0, [3]=0x50
```

Limites: até 100 macros; blob total < 65536 bytes.

Sequência: `0xAB`+ACK → aleatório → `0x02`+ACK → `0x0C` com `[9..10]=páginas+1` → páginas de 64 bytes do blob (`[1..64]`) → terminadora `AA 55` → `0x02`+ACK → `0xE0`+ACK → `0x13`+ACK → `0xE0`+ACK → `0x12`+ACK.

A macro é então referenciada na key matrix pelo índice (tipo `06`).

## Reset

Não há comando de "factory reset" no MKW100. "Restaurar padrões" = enviar key matrix toda zerada (tipo `00`) e o efeito wave padrão.
