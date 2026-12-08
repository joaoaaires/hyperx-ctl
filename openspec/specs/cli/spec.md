# cli Specification

## Purpose

Expor todas as capacidades de controle dos periféricos por uma interface de linha de comando no Windows, com saída legível para humanos e em JSON para automação.

## Requirements

### Requirement: Comandos por capacidade
A CLI SHALL oferecer comandos para listar dispositivos, configurar iluminação, configurar desempenho do mouse, consultar bateria, aplicar remapeamentos/macros a partir de arquivo e restaurar padrões.

#### Scenario: Ajuda
- **WHEN** o usuário executa a CLI com `--help`
- **THEN** a CLI lista todos os comandos com uma descrição curta de cada um

### Requirement: Seleção de dispositivo
A CLI SHALL selecionar automaticamente o dispositivo quando houver apenas um compatível com o comando, e MUST exigir seleção explícita quando houver mais de um.

#### Scenario: Dois dispositivos compatíveis
- **WHEN** dois mouses suportados estão conectados e o usuário executa um comando de mouse sem selecionar o dispositivo
- **THEN** a CLI recusa e lista os identificadores disponíveis

### Requirement: Saída JSON
A CLI SHALL oferecer saída em JSON estável para todos os comandos de leitura.

#### Scenario: Bateria em JSON
- **WHEN** o usuário consulta a bateria com a opção de saída JSON
- **THEN** a CLI imprime um objeto JSON com o nível e o estado de carga, e nada além dele na saída padrão

### Requirement: Códigos de saída
A CLI SHALL retornar código 0 em sucesso e códigos não-zero distintos para: dispositivo não encontrado, dispositivo em uso, erro de validação, timeout/erro de comunicação e função não suportada.

#### Scenario: Validação falha
- **WHEN** o usuário passa um valor inválido
- **THEN** a CLI imprime o erro na saída de erro e retorna o código de erro de validação
