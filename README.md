# hyperx-ctl

Ferramenta de linha de comando, aberta e independente, para configurar o **HyperX Alloy MKW100**
e o **HyperX Pulsefire Haste 2 Wireless (PF009)** no Windows, sem o HyperX NGENUITY.

O protocolo foi documentado por engenharia reversa do NGENUITY 2.39 — veja [`docs/protocol/`](docs/protocol/README.md).

| | MKW100 | Haste 2 Wireless |
|---|---|---|
| Iluminação (cor, efeitos, brilho) | ✅ breathing, cycle, solid, wave, stacking | ✅ solid, breathing, cycle (animação gravada como quadros) |
| DPI / polling rate | — | ✅ até 5 estágios, 50–26000 DPI, 125/250/500/1000 Hz |
| Bateria | — | ✅ nível + estado de carga |
| Remapeamento / macros onboard | — (o teclado recusa a gravação) | ✅ |

## Instalação (Windows)

Requer **Node.js 22 LTS ou mais recente** (x64). O `node-hid` já traz binários pré-compilados para Windows.

```powershell
git clone <este repositório>
cd hyperx-ngenuity-core
npm ci
npm run build
npm link        # disponibiliza o comando `hyperx-ctl`
```

**Feche o NGENUITY antes de usar** (inclusive `NGenuity2Helper.exe` no Gerenciador de Tarefas):
os dois disputam o acesso ao dispositivo. Não é preciso instalar driver — tudo usa o driver HID nativo do Windows.

## Uso

```powershell
hyperx-ctl list                                   # dispositivos, firmware e estado
hyperx-ctl battery                                # 87% (descarregando)
hyperx-ctl dpi get
hyperx-ctl dpi set --stages 400,800,1600,3200 --active 2 --polling 1000 --save
hyperx-ctl polling set 500
hyperx-ctl -d mkw100 light color "#ff6600"
hyperx-ctl -d mkw100 light effect wave --speed 4 --brightness 60
hyperx-ctl -d haste2 light effect breathing --color "#00ffff" --save
hyperx-ctl -d haste2 remap apply examples/haste2-remap.json
hyperx-ctl -d mkw100 reset
```

Opções globais: `--device/-d <id|mkw100|haste2>`, `--json`, `--dry-run`, `--timeout <ms>`.
Com um único dispositivo compatível, `--device` é opcional.

### Remapeamento e macros

Arquivos JSON validados por [`schemas/remap.schema.json`](schemas/remap.schema.json) (gerado por `hyperx-ctl schema`).
Só o Haste 2, e só **pelo dongle**: pelo cabo o firmware recusa os comandos de botões e macros, e `remap`/`reset` saem com
código 6. No MKW100, `remap` sai com código 6 (não suportado) e `reset` restaura apenas a iluminação.
Exemplos em [`examples/`](examples). Origem: botões do mouse (`left, right, middle, back, forward, dpi`).
Ações: `default`, `disabled`, `key`, `mouse`, `scroll`, `media`, `dpi`, `macro`.

O arquivo inteiro é validado antes de qualquer byte ser enviado.

### Códigos de saída

| Código | Significado |
|---|---|
| 0 | sucesso |
| 2 | erro de validação / argumentos (ou seleção ambígua de dispositivo) |
| 3 | dispositivo não encontrado |
| 4 | dispositivo em uso (feche o NGENUITY) |
| 5 | timeout ou erro de comunicação (com o NGENUITY aberto o erro costuma ser timeout; a dica sugere fechá-lo) |
| 6 | função não suportada pelo dispositivo |
| 7 | mouse indisponível (desligado/dormindo) |
| 8 | comando bloqueado pela allowlist |

## Segurança

- **Nada de firmware.** Comandos de bootloader/DFU nunca são enviados; dispositivos em modo DFU são listados e ignorados.
- **Allowlist**: cada dispositivo só aceita os comandos documentados; qualquer outro buffer é recusado antes de chegar ao USB.
- **`--dry-run`** mostra exatamente os relatórios (hex) que seriam enviados, sem tocar no dispositivo — funciona até sem o hardware conectado.
- Falha de ACK aborta a sequência antes do commit/save.
- O clique esquerdo só pode ser alterado com `--allow-left-click`; reset de fábrica do mouse exige `--yes`.
- Itens marcados com ⚠️ em `docs/protocol/` ainda não foram confirmados em hardware — veja [`docs/hardware-test.md`](docs/hardware-test.md).

Se algo der errado: `hyperx-ctl reset` (ou `reset --factory --yes` no mouse), ou reinstale o NGENUITY e restaure por lá.

## Desenvolvimento

```bash
npm test            # vitest — protocolo, serviços e CLI com transporte simulado
npm run typecheck
```

Reprodução da engenharia reversa (macOS ou Windows):

```bash
python3 -I tools/extract_installer.py refs/HyperX_NGENUITY_Installer_2.39.0.0.exe re/installer
tools/decompile.sh                           # .NET SDK + ilspycmd
python3 -I tools/gen_mkw100_layout.py re/decompiled/NGenuity2Helper src/devices/alloy-mkw100/layout.ts
node tools/pcap-to-fixtures.ts captures/x.pcap test/fixtures/<device>/x.hex   # ver docs/re-capture-guide.md
```

## Nota legal

Projeto independente, sem afiliação com HyperX, HP Inc. ou Kingston. A engenharia reversa foi feita
exclusivamente para **interoperabilidade** com hardware de propriedade do autor. Nenhum binário, asset ou
código do NGENUITY é distribuído neste repositório: `refs/`, `re/` e `captures/` ficam fora do controle de versão.
"HyperX", "NGENUITY", "Alloy" e "Pulsefire" são marcas de seus respectivos donos.
