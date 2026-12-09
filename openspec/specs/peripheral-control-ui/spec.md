# peripheral-control-ui Specification

## Purpose

Interface gráfica por periférico que mostra o estado do Alloy MKW100 e do Pulsefire Haste 2 Wireless e oferece apenas os controles que cada modelo e modo de conexão aceitam, com validação antes de enviar e retorno claro de cada operação.

## Requirements

### Requirement: Visão geral dos periféricos
O sistema SHALL exibir uma tela inicial com um cartão por periférico suportado conectado, mostrando modelo, modo de conexão, situação (disponível, indisponível, em uso, sem resposta) e, para o mouse, a bateria.

#### Scenario: Teclado e mouse conectados
- **WHEN** o MKW100 e o Haste 2 pelo dongle estão conectados e disponíveis
- **THEN** a tela inicial mostra dois cartões, e o do mouse inclui o nível de bateria e o estado de carga

#### Scenario: Nada conectado
- **WHEN** nenhum periférico suportado está conectado
- **THEN** a tela inicial informa que nenhum periférico foi encontrado e que ele aparecerá ao ser conectado

### Requirement: Controles conforme as capacidades
O sistema SHALL exibir, para cada periférico, somente as seções de controle correspondentes às capacidades do modelo, e MUST exibir como desabilitada, com o motivo, toda função que o modo de conexão atual não suporta.

#### Scenario: Teclado sem remapeamento
- **WHEN** o usuário abre o MKW100
- **THEN** o app mostra apenas iluminação e restauração de padrões, e não mostra controles de DPI, polling, bateria, botões ou macros

#### Scenario: Mouse pelo cabo
- **WHEN** o usuário abre o Haste 2 conectado pelo cabo
- **THEN** a seção de botões e macros aparece desabilitada com a mensagem de que só funciona pelo dongle

#### Scenario: Mouse indisponível
- **WHEN** o Haste 2 pelo dongle está indisponível (desligado ou dormindo)
- **THEN** todos os controles de escrita aparecem desabilitados com o motivo, e os últimos valores lidos continuam visíveis

### Requirement: Iluminação
O sistema SHALL permitir escolher cor (seletor e `#RRGGBB`), efeito da lista suportada pelo modelo e brilho de 0 a 100; e, no teclado, velocidade de 1 a 5 e direção da wave; e no mouse, gravar ou não no perfil onboard.

#### Scenario: Cor do teclado
- **WHEN** o usuário escolhe vermelho e aplica no MKW100
- **THEN** o teclado fica vermelho e o app passa a mostrar vermelho como última iluminação aplicada

#### Scenario: Efeito fora da lista
- **WHEN** o usuário abre a lista de efeitos do mouse
- **THEN** a lista contém apenas solid, breathing e cycle

#### Scenario: Gravar no mouse
- **WHEN** o usuário aplica uma cor ao mouse com a opção de gravar marcada
- **THEN** a cor é gravada no perfil onboard e o app informa que ela foi salva no dispositivo

### Requirement: Desempenho do mouse
O sistema SHALL exibir os estágios de DPI lidos do mouse e permitir editar de 1 a 5 estágios (valor e estágio ativo) e o polling entre os valores suportados, rejeitando valores fora da faixa antes de enviar.

#### Scenario: Editar estágios
- **WHEN** o usuário define os estágios 800, 1600 e 3200 com o estágio 2 ativo e aplica com a opção de gravar
- **THEN** o mouse passa a ter esses três estágios com 1600 DPI ativo, e o app relê e mostra os valores gravados

#### Scenario: DPI fora da faixa
- **WHEN** o usuário digita 30000 DPI em um estágio
- **THEN** o campo é marcado como inválido, o botão de aplicar fica desabilitado e nada é enviado

### Requirement: Botões e macros do mouse
O sistema SHALL permitir atribuir a cada botão programável do Haste 2 uma ação suportada (clique, tecla, mídia, função de DPI, macro ou desabilitado), editar macros com atrasos e aplicar o conjunto inteiro de uma vez, mantendo a proteção do clique esquerdo.

#### Scenario: Botão voltar vira F13
- **WHEN** o usuário atribui F13 ao botão voltar e aplica pelo dongle
- **THEN** o botão voltar passa a enviar F13

#### Scenario: Clique esquerdo
- **WHEN** o usuário altera ou desabilita o clique esquerdo
- **THEN** o app exige uma confirmação explícita antes de aplicar, e sem ela nada é enviado

#### Scenario: Macro grande demais
- **WHEN** a macro editada excede o limite de ações do mouse
- **THEN** o app indica o limite, mantém o botão de aplicar desabilitado e nada é enviado

### Requirement: Restauração de padrões
O sistema SHALL oferecer, no mouse, restaurar botões e macros (pelo dongle) e reset de fábrica completo, e, no teclado, restaurar a iluminação de fábrica, pedindo confirmação antes de toda restauração.

#### Scenario: Reset de fábrica do mouse
- **WHEN** o usuário aciona o reset de fábrica do mouse
- **THEN** o app pede confirmação informando que DPI, iluminação e botões serão apagados, e só envia o comando depois da confirmação

#### Scenario: Restaurar teclado
- **WHEN** o usuário confirma a restauração no MKW100
- **THEN** o teclado volta à wave de fábrica

### Requirement: Retorno das operações
O sistema SHALL indicar o andamento de cada operação, bloquear novas escritas no mesmo periférico até ela terminar e exibir o resultado ou o erro com a dica correspondente (por exemplo, fechar o NGENUITY).

#### Scenario: Operação concluída
- **WHEN** uma operação de escrita termina com sucesso
- **THEN** o app mostra uma confirmação e atualiza os valores exibidos

#### Scenario: Timeout
- **WHEN** uma operação falha por timeout
- **THEN** o app mostra o erro com a sugestão de fechar o NGENUITY e o NGenuity2Helper, e os valores exibidos continuam sendo os últimos lidos

#### Scenario: Cliques repetidos
- **WHEN** o usuário aciona "aplicar" de novo enquanto uma escrita no mesmo periférico ainda está em andamento
- **THEN** a segunda escrita não é iniciada até a primeira terminar
