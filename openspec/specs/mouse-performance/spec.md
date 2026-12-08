# mouse-performance Specification

## Purpose

Ler e configurar os parâmetros de desempenho do Pulsefire Haste 2 Wireless: estágios de DPI, estágio ativo e polling rate.

## Requirements

### Requirement: Estágios de DPI
O sistema SHALL ler e configurar os estágios de DPI do mouse (quantidade de estágios, valor de cada estágio e estado habilitado), respeitando a faixa e o passo de DPI documentados para o sensor, e MUST rejeitar valores fora da faixa ou fora do passo.

#### Scenario: Definir estágios válidos
- **WHEN** o usuário define os estágios 400, 800, 1600 e 3200
- **THEN** o mouse passa a alternar entre esses valores pelo botão de DPI

#### Scenario: DPI fora da faixa
- **WHEN** o usuário define um estágio acima do máximo suportado pelo sensor
- **THEN** o sistema recusa com erro indicando a faixa e o passo válidos

### Requirement: Estágio de DPI ativo
O sistema SHALL ler e definir qual estágio de DPI está ativo.

#### Scenario: Selecionar estágio
- **WHEN** o usuário seleciona o estágio 2
- **THEN** o mouse passa a usar imediatamente o DPI do estágio 2

### Requirement: Polling rate
O sistema SHALL ler e configurar a polling rate apenas entre os valores suportados pelo modo de conexão atual, e MUST rejeitar valores não suportados.

#### Scenario: Polling rate suportada
- **WHEN** o usuário define 1000 Hz com o mouse conectado pelo dongle
- **THEN** o mouse passa a reportar a 1000 Hz

#### Scenario: Polling rate não suportada
- **WHEN** o usuário define um valor que não está na lista suportada
- **THEN** o sistema recusa e lista os valores válidos

### Requirement: Leitura da configuração atual
O sistema SHALL exibir a configuração de desempenho atual lida do próprio mouse, e não de um cache local.

#### Scenario: Consultar configuração
- **WHEN** o usuário consulta a configuração de desempenho
- **THEN** o sistema mostra estágios de DPI, estágio ativo e polling rate lidos do dispositivo
