# device-monitoring Specification

## Purpose

Perceber sozinho quando o Alloy MKW100 e o Pulsefire Haste 2 Wireless são conectados ou desconectados e manter atualizado o estado atual de cada periférico, para que o app de desktop mostre sempre o que está ligado e como está.

## Requirements

### Requirement: Detecção de conexão e desconexão
O sistema SHALL detectar, sem ação do usuário, a conexão e a desconexão do MKW100, do Haste 2 pelo cabo e do dongle do Haste 2, em até 3 segundos, enquanto o app estiver aberto ou na bandeja.

#### Scenario: Mouse conectado pelo cabo
- **WHEN** o usuário conecta o cabo USB do Haste 2 com o app em execução
- **THEN** em até 3 segundos o app passa a listar `haste2:wired` como conectado

#### Scenario: Teclado desconectado
- **WHEN** o usuário desconecta o MKW100
- **THEN** em até 3 segundos o app deixa de listar o teclado como conectado e desabilita os controles dele

#### Scenario: Dispositivo não suportado
- **WHEN** outro dispositivo USB é conectado ou desconectado
- **THEN** a lista de periféricos do app não muda e nenhum aviso é exibido

### Requirement: Disponibilidade do mouse pelo dongle
O sistema SHALL distinguir o dongle conectado com o mouse disponível do dongle com o mouse desligado, dormindo, fora de alcance ou ligado pelo cabo, e SHALL atualizar essa situação periodicamente enquanto o dongle estiver conectado.

#### Scenario: Mouse acorda
- **WHEN** o dongle está conectado, o mouse estava dormindo e o usuário o move
- **THEN** o app passa a mostrar o mouse como disponível na próxima verificação periódica, sem exigir reconexão

#### Scenario: Mouse dorme
- **WHEN** o mouse ligado pelo dongle entra em modo de espera
- **THEN** o app mostra o mouse como indisponível e desabilita os controles de escrita

### Requirement: Leitura do estado ao conectar
O sistema SHALL, a cada periférico detectado, ler o estado atual dele somente com comandos de leitura e MUST NOT enviar comandos de escrita como consequência da detecção.

#### Scenario: Estado do mouse
- **WHEN** o Haste 2 é detectado e está disponível
- **THEN** o app mostra o firmware, a bateria (nível e estado de carga), os estágios de DPI com cores, o estágio ativo e o polling lidos do mouse

#### Scenario: Estado do teclado
- **WHEN** o MKW100 é detectado
- **THEN** o app mostra o firmware, o layout informado pelo teclado e a última iluminação aplicada pela ferramenta, identificada como "última aplicada"

#### Scenario: Leitura não altera o dispositivo
- **WHEN** um periférico é conectado
- **THEN** nenhum comando de iluminação, desempenho, remapeamento ou reset é enviado a ele

### Requirement: Atualização periódica do estado variável
O sistema SHALL reler periodicamente a bateria e o estado de carga do mouse disponível, e SHALL oferecer uma ação de atualização manual para qualquer periférico conectado.

#### Scenario: Bateria atualizada
- **WHEN** o mouse disponível permanece conectado por mais que o intervalo de atualização
- **THEN** o nível de bateria exibido reflete uma leitura feita dentro desse intervalo

#### Scenario: Atualizar manualmente
- **WHEN** o usuário aciona "atualizar" em um periférico conectado
- **THEN** o app relê o estado daquele periférico e substitui os valores exibidos

### Requirement: Avisos de conexão
O sistema SHALL emitir uma notificação do Windows quando um periférico suportado for conectado ou desconectado, e quando a bateria do mouse cair a 15 % ou menos sem estar carregando.

#### Scenario: Notificação de conexão
- **WHEN** o MKW100 é conectado com o app na bandeja
- **THEN** o Windows exibe uma notificação informando que o teclado foi conectado

#### Scenario: Bateria baixa
- **WHEN** uma leitura de bateria do mouse retorna 15 % ou menos e o mouse não está carregando
- **THEN** o app exibe uma notificação de bateria baixa uma única vez até que a bateria volte a subir acima de 15 % ou comece a carregar

### Requirement: Falha de leitura
O sistema SHALL mostrar o periférico como conectado mesmo quando a leitura do estado falhar, indicando o motivo (em uso por outro programa, sem resposta ou mouse indisponível) e permitindo tentar de novo.

#### Scenario: NGENUITY em execução
- **WHEN** a leitura do estado falha por timeout ou porque o dispositivo está em uso
- **THEN** o app mostra o periférico com o aviso do motivo, sugere fechar o NGENUITY e oferece "tentar de novo"
