# mouse-battery Specification

## Purpose

Informar o nível de bateria e o estado de carga do Pulsefire Haste 2 Wireless, sem necessidade do NGENUITY.

## Requirements

### Requirement: Nível de bateria
O sistema SHALL ler do mouse o nível de bateria em porcentagem (0–100).

#### Scenario: Mouse sem fio ativo
- **WHEN** o usuário consulta a bateria com o mouse ligado via dongle
- **THEN** o sistema exibe a porcentagem atual de bateria

### Requirement: Estado de carga
O sistema SHALL informar se o mouse está carregando, descarregando ou com carga completa.

#### Scenario: Mouse carregando pelo cabo
- **WHEN** o mouse está conectado pelo cabo USB
- **THEN** o sistema informa o estado "carregando" ou "carga completa" junto com a porcentagem

### Requirement: Bateria indisponível
O sistema SHALL informar explicitamente quando a bateria não pode ser lida, em vez de exibir um valor inventado ou zero.

#### Scenario: Mouse dormindo
- **WHEN** o mouse está em modo de suspensão e não responde
- **THEN** o sistema informa "bateria indisponível: mouse inativo"
