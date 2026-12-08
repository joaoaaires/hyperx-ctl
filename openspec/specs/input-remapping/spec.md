# input-remapping Specification

## Purpose

Remapear botões e gravar macros na memória onboard do Pulsefire Haste 2 Wireless. O Alloy MKW100 não tem remapeamento nem macros por esta ferramenta: o teclado recusa a sequência de gravação (confirmado em hardware).

## Requirements

### Requirement: Remapeamento de botões do mouse
O sistema SHALL atribuir a cada botão programável do Haste 2 uma ação: clique de mouse, tecla do teclado, tecla de mídia, função de DPI, macro, ou desabilitado.

#### Scenario: Botão lateral vira tecla
- **WHEN** o usuário atribui a tecla `F13` ao botão lateral traseiro
- **THEN** ao pressionar o botão lateral, o sistema operacional recebe `F13`

#### Scenario: Mouse conectado pelo cabo
- **WHEN** o usuário tenta aplicar um remapeamento ou uma macro ao Haste 2 conectado pelo cabo USB
- **THEN** o sistema informa que a função não é suportada pelo cabo e orienta a usar o dongle, sem enviar bytes (o firmware recusa os comandos de botões e macros nesse modo)

#### Scenario: Clique esquerdo protegido
- **WHEN** o usuário tenta desabilitar ou remapear o clique esquerdo sem confirmação explícita
- **THEN** o sistema recusa a operação para evitar deixar o mouse inutilizável

### Requirement: Remapeamento de teclas do teclado
O sistema MUST tratar remapeamento de teclas e macros como não suportados no MKW100 e reportar a função como não suportada para o modelo, sem enviar bytes ao dispositivo.

#### Scenario: Teclado sem suporte a remapeamento
- **WHEN** o usuário tenta aplicar um remapeamento ou uma macro ao MKW100
- **THEN** o sistema informa "não suportado neste dispositivo" sem enviar bytes

### Requirement: Macros onboard
O sistema SHALL gravar macros (sequência de teclas/cliques com atrasos em milissegundos) na memória onboard, respeitando o limite de tamanho e quantidade de macros do dispositivo, e MUST rejeitar macros que excedam esses limites.

#### Scenario: Macro válida
- **WHEN** o usuário grava uma macro "Ctrl+C, 50 ms, Ctrl+V" e a atribui a um botão
- **THEN** ao pressionar o botão, o dispositivo executa a sequência sem software rodando

#### Scenario: Macro grande demais
- **WHEN** a macro excede a capacidade de memória do dispositivo
- **THEN** o sistema recusa com erro informando o limite

### Requirement: Definição em arquivo
O sistema SHALL aceitar remapeamentos e macros a partir de um arquivo de configuração declarativo, validando o arquivo inteiro antes de enviar qualquer byte.

#### Scenario: Arquivo com erro
- **WHEN** o arquivo contém uma ação inválida em uma das entradas
- **THEN** o sistema aponta a entrada inválida e não aplica nenhuma das alterações

### Requirement: Restauração de padrões
O sistema SHALL restaurar o mapeamento de fábrica dos botões do Haste 2 conectado pelo dongle; pelo cabo, MUST reportar a restauração de botões como não suportada, sem enviar bytes. No MKW100, que não tem remapeamento, a restauração de padrões SHALL restaurar a iluminação de fábrica.

#### Scenario: Reset do mouse
- **WHEN** o usuário executa a restauração de padrões do Haste 2
- **THEN** todos os botões voltam ao comportamento original de fábrica

#### Scenario: Reset do teclado
- **WHEN** o usuário executa a restauração de padrões do MKW100
- **THEN** o sistema restaura a iluminação de fábrica e não envia comandos de remapeamento ou macro
