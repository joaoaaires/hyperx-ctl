# desktop-app Specification

## Purpose

App de desktop para Windows que hospeda a interface dos periféricos HyperX: janela, ícone na bandeja com notificações, início com o Windows, instância única, convivência com o NGENUITY e a CLI, e instalador.

## Requirements

### Requirement: Janela e bandeja
O sistema SHALL manter um ícone na bandeja do Windows enquanto estiver em execução, e fechar a janela MUST ocultá-la para a bandeja sem encerrar o app; o app só encerra pela opção "Sair".

#### Scenario: Fechar a janela
- **WHEN** o usuário fecha a janela principal
- **THEN** a janela some, o ícone continua na bandeja e a detecção de conexão continua funcionando

#### Scenario: Menu da bandeja
- **WHEN** o usuário clica com o botão direito no ícone da bandeja
- **THEN** o menu mostra "Abrir", a bateria atual do mouse (quando disponível) e "Sair"

#### Scenario: Sair
- **WHEN** o usuário escolhe "Sair" no menu da bandeja
- **THEN** o app libera qualquer dispositivo aberto e encerra

### Requirement: Iniciar com o Windows
O sistema SHALL oferecer uma opção, desligada por padrão, para iniciar com o Windows diretamente na bandeja, sem abrir a janela.

#### Scenario: Opção ligada
- **WHEN** o usuário liga a opção e reinicia o Windows
- **THEN** o app inicia na bandeja sem mostrar a janela e já detecta os periféricos conectados

### Requirement: Instância única
O sistema SHALL executar uma única instância; uma segunda execução MUST trazer a janela da instância existente para a frente e encerrar.

#### Scenario: Abrir de novo
- **WHEN** o app já está na bandeja e o usuário o abre pelo menu Iniciar
- **THEN** a janela da instância existente aparece e nenhum segundo ícone surge na bandeja

### Requirement: Convivência com outros programas
O sistema SHALL abrir a interface de controle de um periférico apenas durante cada leitura ou escrita, liberando-a em seguida, para que a CLI e outros programas possam usá-la entre operações.

#### Scenario: CLI com o app aberto
- **WHEN** o app está em execução e ocioso e o usuário roda `hyperx-ctl battery`
- **THEN** a CLI consegue ler a bateria normalmente

#### Scenario: NGENUITY aberto
- **WHEN** o NGENUITY é detectado em execução
- **THEN** o app exibe um aviso permanente de que o NGENUITY pode causar falhas e sugere fechá-lo, sem impedir o uso

### Requirement: Instalador para Windows
O sistema SHALL ser distribuído como instalador NSIS para Windows x64 que instala o app com o suporte HID nativo incluído, cria atalho no menu Iniciar e registra um desinstalador.

#### Scenario: Instalação limpa
- **WHEN** o usuário executa o instalador num Windows x64 sem Node.js instalado
- **THEN** o app é instalado, abre pelo menu Iniciar e detecta os periféricos conectados

#### Scenario: Desinstalação
- **WHEN** o usuário desinstala o app pelas configurações do Windows
- **THEN** os arquivos do app, o atalho e a entrada de inicialização com o Windows são removidos
