# Checklist de teste em hardware (Windows)

Derivado dos cenários em `openspec/changes/hyperx-peripheral-controller/specs/`. Execute **na ordem**:
primeiro leituras e dry-run, depois reset, por último escritas. Feche o NGENUITY (inclusive o
`NGenuity2Helper.exe` no Gerenciador de Tarefas) antes de começar.

Anote para cada item: ✅ / ❌ + observação. Itens com ⚠️ validam suposições da engenharia reversa —
se falharem, registre a saída de `--dry-run` e uma captura USB (`docs/re-capture-guide.md`).

## 0. Preparação

- [ ] `npm ci && npm run build`
- [ ] Versão de firmware anotada: MKW100 `____`, dongle `____`, mouse no cabo `____`

### Duas passagens para o Haste 2

Com o cabo conectado, o mouse desativa o link 2.4 GHz: o dongle continua enumerado, mas aparece como
`mouse-unavailable`. Por isso **todos os itens do mouse (seções 1–5) são executados duas vezes**:

| Passagem | Montagem | `--device` | Esperado em `list` |
|---|---|---|---|
| **A — cabo** | Mouse no cabo USB (dongle pode ficar plugado) | `haste2:wired` | `haste2:wired` `ok`; `haste2:dongle` `mouse-unavailable` |
| **B — sem cabo** | Cabo **desconectado**, mouse ligado, só o dongle | `haste2:dongle` | apenas `haste2:dongle` `ok` |

Marque cada item do mouse como `A ✅ / B ✅`. Itens só de cabo (ex.: "carregando") valem apenas para A;
itens de sono/fora de alcance valem apenas para B.

## 1. Descoberta (device-discovery)

- [ ] (B) Teclado + dongle com mouse ligado e **sem cabo**: `hyperx-ctl list` mostra `mkw100:wired` e `haste2:dongle` com status `ok`
- [ ] (A) Mouse pelo cabo: `list` mostra `haste2:wired` `ok` e o dongle como `mouse-unavailable`
- [ ] (A→B) Desconectar o cabo com o dongle plugado: em poucos segundos `haste2:dongle` passa a `ok`
- [ ] Sem nenhum dispositivo: `list` → "Nenhum dispositivo suportado encontrado." e exit 0
- [ ] Mouse desligado com dongle conectado: `list` → `mouse-unavailable`; `hyperx-ctl light color #ff0000 -d haste2` → exit 7, nada muda
- [ ] Com o NGENUITY aberto: algum comando → exit 4 (se a interface não abrir) ou exit 5 com dica para fechar o NGENUITY (se o helper disputar o dispositivo)
- [ ] Digitação e movimento do mouse continuam normais durante todos os testes (interface vendor apenas)
- [ ] `--dry-run` em qualquer comando de escrita imprime hex e o dispositivo não muda

## 2. Bateria (mouse-battery)

- [ ] Pelo dongle: `hyperx-ctl battery` mostra % coerente com o NGENUITY
- [ ] Pelo cabo: estado "carregando" ou "carga completa"
- [ ] Mouse dormindo (esperar o sleep): "bateria indisponível: mouse inativo", exit 7

## 3. Desempenho (mouse-performance)

- [ ] ⚠️ `hyperx-ctl dpi get` devolve estágios/polling coerentes (valida o layout presumido da resposta `0x33`)
- [ ] `dpi set --stages 400,800,1600,3200 --active 1 --polling 1000` → botão de DPI alterna entre os 4 valores
- [ ] ⚠️ estágio ativo é 1-based na CLI e o LED do estágio confere (valida índice 0-based no protocolo)
- [ ] `dpi set --stages 30000` → exit 2, nada enviado
- [ ] `polling set 500` → confirmar com um medidor de polling (ex.: site/app de teste de mouse)
- [ ] `polling set 2000` → exit 2 listando 125, 250, 500, 1000
- [ ] `dpi set ... --save`, desconectar/reconectar → mantém

## 4. Iluminação (rgb-lighting)

Teclado:
- [ ] `light color #ff0000 -d mkw100` → todo vermelho
- [ ] `light effect cycle --speed 5`, `breathing`, `wave --direction 0..3`, `stacking` → cada efeito aparece
- [ ] ⚠️ anotar qual direção visual corresponde a cada valor 0–3 da wave
- [ ] `light brightness 20` / `100` → níveis visivelmente diferentes
- [ ] `light brightness 150` → exit 2
- [ ] `light effect confetti` → exit 2 listando efeitos
- [ ] ⚠️ Desconectar/reconectar → efeito permanece (persistência implícita do firmware)

Mouse:
- [ ] ⚠️ `light color #00ff00 -d haste2` (sem `--save`) → LED verde; observar se volta ao anterior depois de alguns segundos
- [ ] `light color #0000ff --save` → reconectar → continua azul
- [ ] ⚠️ `light effect breathing` e `cycle` (sem e com `--save`) → animação aparece
- [ ] `light brightness 50` → LED mais fraco

## 5. Remapeamento e macros (input-remapping)

- [ ] `remap apply examples/haste2-remap.json -d haste2` → botão voltar envia F13 (testar em um key tester), avançar executa Ctrl+C / Ctrl+V
- [ ] Arquivo com `"left": {"type": "disabled"}` sem `--allow-left-click` → exit 2, nada enviado
- [ ] Arquivo com uma tecla inválida → exit 2 apontando `bindings.<botão>`, nada enviado
- [ ] `reset -d haste2:dongle` → todos os botões voltam ao padrão
- [ ] `remap apply examples/haste2-remap.json -d haste2:wired` e `reset -d haste2:wired` → exit 6 "não suportado pelo cabo", nada enviado
- [ ] `remap apply examples/haste2-remap.json -d mkw100` → exit de "não suportado neste dispositivo", nada enviado
- [ ] `reset -d mkw100` → só a iluminação volta ao padrão de fábrica (wave); nenhum comando `0xAB`/`0x08`/`0x0C` no `--dry-run`

## 6. CLI

- [ ] `--json` em `list`, `battery`, `dpi get` → apenas JSON no stdout (`| ConvertFrom-Json` no PowerShell funciona)
- [ ] Dois mouses conectados (cabo + dongle) sem `--device` → exit 2 listando os ids

## Registro de execuções

### 2026-12-08 — leituras e DPI (MKW100 fw 2102, Haste 2 fw 1100)

| Item | Passagem A (cabo) | Passagem B (dongle, sem cabo) |
|---|---|---|
| `list` | ✅ `haste2:wired` ok, dongle `mouse-unavailable` | ✅ só `haste2:dongle` ok |
| Firmware reportado pelo dongle | `4100` (versão do próprio dongle) | `1100` (versão do mouse) |
| `battery` | ✅ 39 %, carregando | ✅ 41 %, descarregando |
| `battery` sem `--device` | ✅ exit 2 listando os dois ids | ✅ seleciona o dongle sozinho |
| `dpi get` / `polling get` | ❌ antes da correção | ✅ depois da correção: 200/400/800/1600, ativo 4, 1000 Hz |
| ⚠️ layout `0x33/2`, índice 0-based, unidade `dpi/50` | — | ✅ escrita + leitura e restauração do bloco original |
| `--dry-run` | ✅ | ✅ |

Ainda falta: as escritas visuais (iluminação, remap, reset), a persistência e `dpi get` na passagem A depois da correção.

### 2026-12-08 (2) — validações sem escrita, passagem B

| Item | Resultado |
|---|---|
| `dpi get` / `polling get` | ✅ 200/400/800/1600, ativo 4, 1000 Hz |
| `dpi set --stages 30000` | ✅ exit 2, faixa 50–26000 |
| `polling set 2000` | ✅ exit 2 listando 125/250/500/1000 |
| `light brightness 150` | ✅ exit 2 |
| `light effect confetti -d mkw100` | ✅ exit 2 listando breathing, cycle, solid, wave, stacking |
| `--json` em `list`, `battery`, `dpi get` | ✅ só JSON no stdout |
| `--dry-run light color #ff0000 -d mkw100` | ✅ hex no stderr, nada enviado |

### 2026-12-08 (3) — escritas, passagem B (dongle, sem cabo)

| Item | Resultado |
|---|---|
| NGENUITY aberto (`NGenuity2Helper.exe`) | ⚠️ nenhum comando é recusado com exit 4. Cerca de 13 % dos comandos do teclado dão timeout (exit 5), porque o helper envia `0xE0` ao mesmo tempo. Sem o helper: 0/15 falhas |
| Teclado `light color #ff0000` | ✅ todo vermelho |
| Teclado `breathing`, `cycle --speed 5`, `stacking` | ✅ (stacking empilha da direita para a esquerda e desempilha da esquerda para a direita) |
| ⚠️ Teclado wave 0/1/2/3 | ✅ esquerda→direita / direita→esquerda / baixo→cima / cima→baixo |
| Teclado `brightness 20` / `100` | ✅ |
| ⚠️ Teclado: desconectar e reconectar | ✅ mantém cor e brilho |
| Mouse dormindo | ✅ `light color` → exit 7 com dica |
| ⚠️ Mouse `light color #00ff00` sem `--save` | ❌ → ✅ o quadro `0x44/2` era sobrescrito pela animação onboard. Corrigido: upload de quadros com máscara 0 |
| ⚠️ Mouse `breathing` / `cycle` ao vivo | ✅ |
| Mouse `brightness 50` | ✅ |
| Mouse `light color #0000ff --save` + religar | ✅ continua azul |
| `dpi set --stages 400,800,1600,3200 --active 1` | ✅ botão alterna os 4 e as cores do LED conferem (estágio ativo 1-based confirmado) |
| `dpi set` completo trocava as cores dos estágios | ❌ → ✅ agora lê o mouse antes e mantém as cores |
| `polling set 500` | ✅ medidor: ~500 Hz |
| DPI/polling sem `--save` + religar | ✅ volta ao perfil onboard |
| `dpi set ... --save` + religar | ✅ mantém. Configuração original restaurada e salva depois |
| `remap apply` com `left: disabled` sem `--allow-left-click` / tecla inválida | ✅ exit 2, nada enviado |
| `remap apply examples/haste2-remap.json` | ✅ voltar = F13, avançar = copiar/colar, DPI alterna |
| `reset -d haste2` | ❌ → ✅ antes só valia depois de religar (e com máscara 0 não limpava o perfil). Corrigido: limpa o perfil e grava o mapeamento de fábrica. Testado antes e depois de religar |
| ⚠️ `remap apply examples/mkw100-remap.json` | ❌ **bloqueado**: o teclado recusa `0x02` depois de `0xAB` (status `0xff`) e também `0x08`/`0x0C`. Ver `docs/protocol/alloy-mkw100.md` |

Ainda falta: remap e `reset` do teclado (bloqueados pelo item acima), a passagem A (cabo) das escritas do mouse,
nenhum dispositivo conectado e NGENUITY com a janela aberta.

### 2026-12-08 (4) — leituras, passagem A (cabo), depois da 6.2

| Item | Resultado |
|---|---|
| `list` com cabo + dongle | ✅ `haste2:wired` `ok` (fw 1100), dongle `mouse-unavailable` (fw 4100), `mkw100:wired` `ok` (fw 2102) |
| `battery` pelo cabo | ✅ 41 % (carregando) |
| `dpi get` pelo cabo | ✅ 4 estágios 200/400/800/1600, ativo 4, 1000 Hz, cores coerentes |
| `--json battery` / `--json dpi get` | ✅ só JSON no stdout |
| Dois mouses (cabo + dongle) sem `--device` | ✅ exit 2 listando `haste2:dongle, haste2:wired` |
| `remap apply examples/haste2-remap.json -d mkw100` | ✅ exit 6 "não suportado neste dispositivo", nada aberto |
| `--dry-run -d mkw100 reset` | ✅ só a transação de iluminação (`0x0A` … `0x02`), sem `0xAB`/`0x08`/`0x0C` |

Ainda falta: `reset -d mkw100` real (iluminação volta à wave de fábrica), as escritas do mouse pelo cabo (passagem A),
desconectar o cabo com o dongle plugado (A→B), nenhum dispositivo conectado e NGENUITY com a janela aberta.

### 2026-12-08 (5) — reset do teclado e escritas do mouse, passagem A (cabo)

| Item | Resultado |
|---|---|
| NGENUITY aberto (`NGenuity2` + helper): `reset -d mkw100` | ⚠️ exit 5: o teclado respondeu status `0xff` ao `0x02` final. Mesmo comportamento da execução (3): não há exit 4 com o NGENUITY aberto |
| `reset -d mkw100` com o NGENUITY fechado | ✅ exit 0, a iluminação volta à wave de fábrica |
| Mouse `light color #00ff00` sem `--save` | ✅ verde, não volta |
| Mouse `breathing` / `cycle` ao vivo | ✅ |
| Mouse `brightness 50` | ✅ mais fraco, efeito continua |
| Mouse `light color #0000ff --save` + reconectar o cabo | ✅ continua azul |
| `dpi set --stages 400,800,1600,3200 --active 1 --polling 500 --save` + reconectar | ✅ alterna os 4, mantém, `dpi get` confere |
| ⚠️ `remap apply examples/haste2-remap.json` (com e sem `save`) | ❌ exit 5: o mouse responde ACK com status `0x01` (falha) a `0x20/5` (máscara 0, 0 + apagar MCU, 1) e a `0x22/7`. Leitura e as outras escritas funcionam pelo cabo. Pelo dongle o mesmo arquivo funcionou na execução (3) |
| Mesmo arquivo pelo dongle (cabo desconectado) | ✅ voltar = F13, avançar = copiar/colar, DPI alterna. **A recusa é só do modo cabo** |
| `reset -d haste2:dongle` | ✅ botões voltam ao padrão |
| Configuração original restaurada e salva pelo dongle | ✅ 200/400/800/1600, estágio 4, 1000 Hz (`dpi get` confere) |

Ainda falta: decidir o remap/`reset` do mouse pelo cabo (recusado pelo firmware 1100: documentar como restrição ou capturar o
NGENUITY pelo cabo), desconectar o cabo com o dongle plugado (A→B) e nenhum dispositivo conectado.

Decisões após a execução (5): remap/`reset` do mouse pelo cabo passam a ser recusados (exit 6, "use o dongle") e o timeout
passa a trazer a dica de fechar o NGENUITY. Falta: `list` sem nenhum dispositivo, e conferir em hardware as duas mudanças acima.

### 2026-12-08 (6) — pendências da 9.2

| Item | Resultado |
|---|---|
| Mouse no cabo: `remap apply examples/haste2-remap.json -d haste2:wired` | ✅ exit 6 "não suportado pelo cabo" + dica do dongle (também em `--json`) |
| Mouse no cabo: `reset -d haste2:wired` | ✅ exit 6 + dica do dongle |
| NGENUITY aberto (`NGenuity2`, `NGenuity2Helper`, `NGenuity2GeneralHelper`): `light color #ff0000 -d mkw100` repetido | ✅ 10 ok, a 11ª dá exit 5 (status `0xff` ao `0x02`) com a dica de fechar o NGENUITY/NGenuity2Helper |
| Nenhum dispositivo conectado, NGENUITY fechado: `list` / `--json list` | ✅ "Nenhum dispositivo suportado encontrado." / `{"devices":[],"dfu":[]}`, exit 0 |

Checklist concluído: todas as pendências da 9.2 foram verificadas em hardware.
