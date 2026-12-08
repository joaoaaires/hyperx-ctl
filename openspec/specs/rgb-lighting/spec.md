# rgb-lighting Specification

## Purpose

Configurar a iluminação RGB do Alloy MKW100 e do Pulsefire Haste 2 Wireless (cor, efeito, brilho e velocidade), substituindo as funções de iluminação do NGENUITY.

## Requirements

### Requirement: Cor estática
O sistema SHALL aplicar uma cor estática (RGB 0–255 por canal ou hexadecimal `#RRGGBB`) a todo o dispositivo selecionado.

#### Scenario: Teclado em cor sólida
- **WHEN** o usuário define a cor `#FF0000` para o MKW100
- **THEN** toda a iluminação do teclado fica vermelha

#### Scenario: Mouse em cor sólida
- **WHEN** o usuário define a cor `#00FF00` para o Haste 2
- **THEN** o LED do mouse fica verde

### Requirement: Efeitos de iluminação
O sistema SHALL aplicar os efeitos nativos de firmware suportados por cada dispositivo (conforme documentado no protocolo) e MUST rejeitar efeitos que o dispositivo não suporta, listando os efeitos válidos.

#### Scenario: Efeito suportado
- **WHEN** o usuário aplica um efeito suportado (ex.: ciclo de cores) com velocidade definida
- **THEN** o dispositivo passa a exibir o efeito na velocidade escolhida

#### Scenario: Efeito não suportado
- **WHEN** o usuário solicita um efeito que o dispositivo não suporta
- **THEN** o sistema recusa o comando sem enviar bytes e lista os efeitos disponíveis para aquele modelo

### Requirement: Brilho
O sistema SHALL ajustar o brilho em escala percentual de 0 a 100, convertendo para a escala nativa do dispositivo, e MUST rejeitar valores fora da faixa.

#### Scenario: Brilho válido
- **WHEN** o usuário define brilho 50
- **THEN** a iluminação do dispositivo fica em aproximadamente metade da intensidade máxima

#### Scenario: Brilho inválido
- **WHEN** o usuário define brilho 150
- **THEN** o sistema recusa o comando com erro de validação e nada é enviado

### Requirement: Persistência da iluminação
O sistema SHALL, quando o dispositivo suportar memória onboard, oferecer gravar a configuração de iluminação de forma que ela permaneça após desconectar e reconectar o dispositivo.

#### Scenario: Configuração persistida
- **WHEN** o usuário aplica uma cor com a opção de salvar e depois reconecta o dispositivo
- **THEN** o dispositivo volta exibindo a mesma cor
