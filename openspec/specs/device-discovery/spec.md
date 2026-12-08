# device-discovery Specification

## Purpose

Encontrar e identificar no Windows os periféricos HyperX suportados (Alloy MKW100 e Pulsefire Haste 2 Wireless), selecionar a interface HID de controle correta e oferecer um canal seguro de envio e recebimento de relatórios HID.

## Requirements

### Requirement: Detecção dos dispositivos suportados
O sistema SHALL enumerar os dispositivos HID conectados e identificar o Alloy MKW100 e o Pulsefire Haste 2 Wireless pelos pares VID/PID documentados no protocolo, reportando para cada um: modelo, modo de conexão (com fio ou dongle 2.4 GHz), versão de firmware quando disponível e um identificador estável para seleção.

#### Scenario: Teclado e mouse conectados
- **WHEN** o MKW100 está conectado por USB e o dongle do Haste 2 está conectado com o mouse ligado
- **THEN** o sistema lista os dois dispositivos com modelo, modo de conexão e identificador

#### Scenario: Mouse conectado por cabo
- **WHEN** o Haste 2 está conectado diretamente pelo cabo USB
- **THEN** o sistema o lista com modo de conexão "com fio"

#### Scenario: Nenhum dispositivo suportado
- **WHEN** nenhum dispositivo com VID/PID suportado está presente
- **THEN** o sistema informa que nenhum dispositivo suportado foi encontrado, sem erro fatal

### Requirement: Dongle sem mouse pareado ou desligado
O sistema SHALL distinguir um dongle presente cujo mouse está desligado, dormindo ou fora de alcance de um mouse disponível, e MUST NOT enviar comandos de escrita nesse estado.

#### Scenario: Mouse desligado
- **WHEN** o dongle está conectado mas o mouse está desligado
- **THEN** o sistema lista o dongle com estado "mouse indisponível" e recusa comandos de configuração do mouse com mensagem explicativa

### Requirement: Seleção da interface de controle
O sistema SHALL abrir apenas a interface HID de controle (vendor-defined) de cada dispositivo e MUST NOT ler ou capturar as interfaces de teclado/mouse usadas para entrada do usuário.

#### Scenario: Dispositivo com múltiplas interfaces
- **WHEN** um dispositivo expõe várias interfaces HID (teclado, consumer control, vendor)
- **THEN** o sistema usa somente a interface vendor documentada no protocolo e a digitação/movimento do usuário continua funcionando normalmente

### Requirement: Transporte HID seguro
O sistema SHALL aplicar timeout a toda leitura de resposta, validar tamanho e cabeçalho das respostas e reportar erro claro quando o dispositivo não responder ou responder de forma inesperada.

#### Scenario: Dispositivo não responde
- **WHEN** um comando é enviado e nenhuma resposta chega dentro do timeout
- **THEN** o sistema aborta a operação, não envia comandos de commit/save subsequentes e reporta erro de timeout

#### Scenario: Dispositivo em uso por outro programa
- **WHEN** a interface de controle não pode ser aberta (ex.: NGENUITY em execução)
- **THEN** o sistema reporta que o dispositivo está em uso e sugere fechar o NGENUITY

#### Scenario: NGENUITY disputando o dispositivo
- **WHEN** a interface abre, mas o NGENUITY (ou o NGenuity2Helper) está em execução e o dispositivo deixa de confirmar um comando dentro do timeout
- **THEN** o sistema reporta erro de timeout e sugere fechar o NGENUITY e o NGenuity2Helper

### Requirement: Modo dry-run
O sistema SHALL oferecer um modo dry-run em que todo relatório que seria escrito é exibido em hexadecimal e nenhum byte é enviado ao dispositivo.

#### Scenario: Dry-run de alteração
- **WHEN** qualquer comando de escrita é executado em modo dry-run
- **THEN** o sistema exibe a sequência de relatórios em hexadecimal e o dispositivo não é alterado
