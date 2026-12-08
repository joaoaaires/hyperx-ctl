## 1. Setup do projeto

- [x] 1.1 Inicializar git, `package.json` (Node 22, TypeScript, ESM) e `tsconfig.json`
- [x] 1.2 Adicionar dependências `node-hid`, `commander`, `zod` e dev `vitest`, `typescript`, `@types/node`
- [x] 1.3 Criar `.gitignore` excluindo `refs/`, `re/`, `captures/`, `node_modules/`, `dist/`
- [x] 1.4 Criar estrutura `src/{transport,devices,services,config,cli}`, `docs/protocol/`, `tools/`, `test/fixtures/`

## 2. Engenharia reversa estática (pode rodar no macOS)

- [x] 2.1 Script `tools/extract_installer.py`: extrair o ZIP/MSIX embutido no `.exe` para `re/installer/` e descompactar `Setup_2.39.0.0_x64.msix` em `re/msix/`
- [x] 2.2 Inventariar `re/msix/`: listar assemblies .NET e DLLs nativas; registrar em `docs/protocol/README.md` quais referenciam MKW100, Haste 2, VIDs `0x03F0`/`0x0951`
- [x] 2.3 Script `tools/decompile.sh` usando `ilspycmd` para descompilar os assemblies relevantes em `re/decompiled/`
- [x] 2.4 Localizar no código descompilado a tabela VID/PID e as classes do Alloy MKW100; documentar em `docs/protocol/alloy-mkw100.md` (interface, report ID/tamanho, tipo de relatório, comandos, checksum, sequência de save)
- [x] 2.5 Mesmo para o Pulsefire Haste 2 Wireless (cabo e dongle) em `docs/protocol/pulsefire-haste2-wireless.md`, incluindo comandos de bateria, DPI, polling, iluminação, botões e macros
- [x] 2.6 Identificar comandos de firmware/bootloader e documentá-los na seção "proibidos" de cada arquivo de protocolo
- [x] 2.7 Responder as Open Questions do design (suporte a remap/macros no MKW100, efeitos do Haste 2, faixas de DPI/polling) e registrar no protocolo

## 3. Engenharia reversa dinâmica (Windows)

- [x] 3.1 Escrever `docs/re-capture-guide.md`: instalar USBPcap + Wireshark, filtro por endereço do dispositivo, um ajuste por captura
- [x] 3.2 Capturar com o NGENUITY: cor estática, cada efeito, brilho, cada estágio de DPI, polling rate, consulta de bateria, remap de botão, macro, reset — em cabo e dongle
- [x] 3.3 Script `tools/pcap-to-fixtures.ts`: extrair relatórios HID das capturas para `test/fixtures/<device>/<caso>.hex`
- [x] 3.4 Confrontar capturas com a análise estática e corrigir a documentação de protocolo

## 4. Transporte HID e registro de dispositivos

- [x] 4.1 Definir interface `Transport` (write, read com timeout, close) e erros tipados (NotFound, InUse, Timeout, BadResponse, Unsupported, Validation)
- [x] 4.2 Implementar `HidTransport` com `node-hid` abrindo por `path` da interface vendor, aplicando timeout e validação de resposta
- [x] 4.3 Implementar `DryRunTransport` (imprime hex, respostas sintéticas) e `MockTransport` (respostas roteirizadas) para testes
- [x] 4.4 Implementar allowlist de comandos por dispositivo no transporte, com teste que garante recusa de comandos não listados
- [x] 4.5 Implementar `devices/registry.ts` com descritores (VID/PID, interface, modo de conexão, capacidades)
- [x] 4.6 Implementar descoberta: enumerar, casar descritores, ler versão de firmware, detectar dongle com mouse indisponível; testes com enumeração mockada

## 5. Protocolo do Pulsefire Haste 2 Wireless

- [x] 5.1 Encode/decode de status de conexão e bateria (nível e estado de carga), com testes contra fixtures
- [x] 5.2 Encode/decode de estágios de DPI, estágio ativo e polling rate, com validação de faixa/passo e testes contra fixtures
- [x] 5.3 Encode de cor, efeitos suportados e brilho do LED, com testes contra fixtures
- [x] 5.4 Encode de ações de botão, macros (com limite de memória) e reset de fábrica, com testes contra fixtures
- [x] 5.5 Encode da sequência de save/commit onboard

## 6. Protocolo do Alloy MKW100

- [x] 6.1 Encode de cor estática, efeitos suportados, brilho e velocidade, com testes contra fixtures
- [x] 6.2 Marcar remap/macros como ausentes no descritor do MKW100 (o firmware recusa a sequência após `0xAB`); `reset` no teclado restaura só a iluminação
- [x] 6.3 Encode da sequência de save/commit e reset de iluminação/padrões

## 7. Serviços

- [x] 7.1 Serviço de iluminação: validar entrada (hex/RGB, brilho 0–100, efeito por modelo), checar capacidade, enviar e opcionalmente salvar
- [x] 7.2 Serviço de desempenho: ler configuração do dispositivo, aplicar DPI/estágio/polling com recusa de valores inválidos
- [x] 7.3 Serviço de bateria: retornar nível/estado ou "indisponível" explícito
- [x] 7.4 Esquema zod do arquivo de remapeamento/macros e geração de JSON Schema em `schemas/remap.schema.json`
- [x] 7.5 Serviço de remapeamento: validar arquivo inteiro, proteger clique esquerdo (exigir confirmação), aplicar e salvar; reset de padrões
- [x] 7.6 Testes dos serviços com `MockTransport` cobrindo os cenários das specs (timeout aborta antes do save, não suportado não envia bytes, etc.)

## 8. CLI

- [x] 8.1 Estrutura `hyperx-ctl` com commander, opções globais `--device`, `--json`, `--dry-run`, `--timeout`
- [x] 8.2 Comandos `list`, `battery`, `dpi get|set`, `polling get|set`, `light color|effect|brightness`, `remap apply <arquivo>`, `reset`
- [x] 8.3 Seleção automática/explícita de dispositivo e códigos de saída distintos por tipo de erro
- [x] 8.4 Saída JSON estável (somente JSON no stdout) e mensagens de erro no stderr, incluindo sugestão de fechar o NGENUITY quando em uso
- [x] 8.5 Testes de CLI (snapshot de `--help`, códigos de saída, JSON) com transporte mockado

## 9. Validação em hardware e documentação

- [x] 9.1 Escrever `docs/hardware-test.md` com checklist derivado dos cenários das specs
- [x] 9.2 Executar o checklist no Windows com MKW100 e Haste 2 (cabo e dongle), começando por leituras e reset, depois escritas
  - Concluído em 2026-12-08. Registro completo em `docs/hardware-test.md` (execuções 1–6).
  - Decidido e implementado: remap/`reset` do mouse **pelo cabo** → exit 6 "não suportado pelo cabo; use o dongle", sem enviar
    bytes (o firmware 1100 recusa `0x20`/`0x22` nesse modo); timeout passa a trazer a dica de fechar o NGENUITY/NGenuity2Helper.
    Spec `input-remapping` e `device-discovery`, design, protocolo, README e testes atualizados. Conferido em hardware (execução 6).
  - Pendências em hardware (todas verificadas):
    - ✅ Sem nenhum dispositivo conectado: `list` → "Nenhum dispositivo suportado encontrado." e exit 0 (execução 6).
    - ✅ Mouse no cabo: `remap apply` e `reset -d haste2:wired` → exit 6 com a dica do dongle (execução 6).
    - ✅ NGENUITY aberto: comando que dá timeout mostra a dica de fechar o NGENUITY (execução 6).
- [x] 9.3 README com instalação no Windows, uso, avisos de segurança e nota legal sobre RE para interoperabilidade
- [x] 9.4 Rodar `openspec validate hyperx-peripheral-controller --strict` e corrigir pendências
