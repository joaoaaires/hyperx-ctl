# Guia de captura USB (Windows)

Objetivo: confirmar no fio o que a análise estática (`docs/protocol/`) descreve e gerar fixtures de teste.
Os pontos marcados com ⚠️ nos documentos de protocolo são a prioridade.

## Ferramentas

1. **Wireshark** com **USBPcap** (marque o USBPcap no instalador do Wireshark). Reinicie depois de instalar.
2. NGENUITY 2.39 instalado (só para gerar o tráfego de referência).
3. Node 22+ neste repositório (para `tools/pcap-to-fixtures.ts`).

## Identificar o dispositivo

1. Gerenciador de Dispositivos → Exibir → Dispositivos por conexão. Ache o hub raiz de cada dispositivo:
   - MKW100: `VID_03F0&PID_0B8F` (ou `VID_0951&PID_1756`)
   - Haste 2 dongle: `VID_03F0&PID_0F98` · cabo: `VID_03F0&PID_0D97`
2. No Wireshark, escolha a interface `USBPcapN` do hub correspondente.
3. Filtro de exibição útil: `usb.idVendor == 0x03f0 || usb.device_address == <endereço>`; para só HID: `usbhid || usb.transfer_type == 0x02`.

## Regras de captura

- **Um ajuste por arquivo.** Abra a captura, faça uma única mudança no NGENUITY, espere 2 s, pare.
- Nome do arquivo: `captures/<device>/<caso>.pcap` (salve como *pcap*, não pcapng). A pasta `captures/` é ignorada pelo git.
- Anote a versão de firmware que o NGENUITY mostra (vai para o nome da pasta das fixtures).

## Casos

| Dispositivo | Caso (nome do arquivo) | Ação no NGENUITY |
|---|---|---|
| mkw100 | `solid-ff0000` | Efeito sólido, cor vermelha |
| mkw100 | `breathing`, `cycle`, `wave`, `stacking` | Selecionar cada efeito |
| mkw100 | `brightness-20`, `brightness-100` | Ajustar brilho |
| mkw100 | `remap-capslock-esc` | Caps Lock → Esc |
| mkw100 | `macro-ctrl-c-v` | Macro Ctrl+C, 50 ms, Ctrl+V na tecla F12 |
| mkw100 | `reset` | Restaurar padrões |
| haste2 (cabo **e** dongle) | `battery` | Abrir a tela do mouse (consulta de bateria) |
| haste2 | `dpi-400-800-1600-3200`, `dpi-active-2` | Estágios / estágio ativo |
| haste2 | `polling-500`, `polling-1000` | Polling rate |
| haste2 | `led-00ff00`, `brightness-50` | Cor / brilho |
| haste2 | `remap-back-f13`, `macro-ctrl-c-v` | Remapear botão / macro |
| haste2 | `sync-onboard` | Salvar na memória do mouse |
| haste2 | `mouse-off` | Desligar o mouse com o dongle conectado |

## Gerar fixtures

```bash
node tools/pcap-to-fixtures.ts captures/mkw100/solid-ff0000.pcap test/fixtures/alloy-mkw100/solid-ff0000.hex
```

Cada linha do `.hex` é um relatório: `OUT|IN|FEAT_SET|FEAT_GET <bytes em hex>`. Compare com o que
`hyperx-ctl --dry-run` gera para o mesmo ajuste e corrija `docs/protocol/` e os codificadores.
