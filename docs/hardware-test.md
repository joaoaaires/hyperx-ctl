# Checklist de teste em hardware (Windows)

Derivado dos cenários em `openspec/changes/hyperx-peripheral-controller/specs/`. Execute **na ordem**:
primeiro leituras e dry-run, depois reset, por último escritas. Feche o NGENUITY (inclusive o
`NGenuity2Helper.exe` no Gerenciador de Tarefas) antes de começar.

Anote para cada item: ✅ / ❌ + observação. Itens com ⚠️ validam suposições da engenharia reversa —
se falharem, registre a saída de `--dry-run` e uma captura USB (`docs/re-capture-guide.md`).

## 0. Preparação

- [ ] `npm ci && npm run build`
- [ ] Versão de firmware anotada: MKW100 `____`, dongle `____`, mouse no cabo `____`

## 1. Descoberta (device-discovery)

- [ ] Teclado + dongle com mouse ligado: `hyperx-ctl list` mostra `mkw100:wired` e `haste2:dongle` com status `ok`
- [ ] Mouse pelo cabo: `list` mostra `haste2:wired`
- [ ] Sem nenhum dispositivo: `list` → "Nenhum dispositivo suportado encontrado." e exit 0
- [ ] Mouse desligado com dongle conectado: `list` → `mouse-unavailable`; `hyperx-ctl light color #ff0000 -d haste2` → exit 7, nada muda
- [ ] Com o NGENUITY aberto: algum comando → exit 4 e dica para fechar o NGENUITY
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
- [ ] `reset -d haste2` → todos os botões voltam ao padrão
- [ ] `remap apply examples/mkw100-remap.json -d mkw100` → Caps Lock vira Esc; F12 play/pause; Pause executa Ctrl+Shift+Esc
- [ ] ⚠️ Teclado: verificar que o remap funciona **sem** o handshake aleatório pós-`0xAB` que o NGENUITY faz
- [ ] `reset -d mkw100` → teclas e iluminação de fábrica
- [ ] Desconectar/reconectar após remap do teclado → mantém

## 6. CLI

- [ ] `--json` em `list`, `battery`, `dpi get` → apenas JSON no stdout (`| ConvertFrom-Json` no PowerShell funciona)
- [ ] Dois mouses conectados (cabo + dongle) sem `--device` → exit 2 listando os ids
