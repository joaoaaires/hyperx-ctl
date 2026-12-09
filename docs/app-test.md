# Checklist de teste do app de desktop (Windows)

Derivado dos cenários em `openspec/changes/hyperx-desktop-app/specs/` (`device-monitoring`,
`peripheral-control-ui`, `desktop-app`). Use um Windows x64 com o MKW100 e o Haste 2 (cabo e dongle).
Feche o NGENUITY (inclusive o `NGenuity2Helper.exe`) antes de começar, exceto na seção 7.

Anote para cada item: ✅ / ❌ + observação.

## 0. Preparação

- [ ] `npm ci && npm run build && npm test && npm run app:build` sem erros
- [ ] `npm run app:dist` gera `release/hyperx-ctl-Desktop-Setup-<versão>.exe`
- [ ] Versões: Windows `____`, firmware MKW100 `____`, dongle `____`, mouse `____`

## 1. Instalação (desktop-app: Instalador para Windows)

- [ ] Numa conta/máquina **sem Node.js**, executar o `Setup.exe` (aviso do SmartScreen: "Mais informações" → "Executar assim mesmo")
- [ ] O app aparece no menu Iniciar como **hyperx-ctl Desktop** e abre por ali
- [ ] Com o teclado e o mouse conectados, os dois aparecem na tela Início (o suporte HID nativo veio no instalador)
- [ ] A bateria do mouse aparece e uma cor aplicada ao teclado funciona

## 2. Detecção de conexão (device-monitoring)

- [ ] Conectar o cabo do Haste 2 com o app aberto: em até 3 s aparece `Mouse` (cabo) na lista
- [ ] Desconectar o MKW100: em até 3 s o teclado some da lista; se a tela dele estava aberta, o app volta para Início
- [ ] Conectar/desconectar outro dispositivo USB (pendrive, outro mouse): a lista não muda e não há notificação
- [ ] Dongle conectado, mouse desligado: o mouse aparece como **indisponível**, controles de escrita desabilitados com o motivo
- [ ] Ligar/mexer o mouse: em até ~5 s passa a **disponível**, sem reconectar o dongle
- [ ] Deixar o mouse dormir: passa a **indisponível**; bateria e DPI continuam visíveis marcados como "última leitura"
- [ ] Ao conectar, nada muda no periférico (cor, DPI e botões continuam como estavam)
- [ ] Mouse disponível por mais de 60 s: a bateria exibida é atualizada (compare com `hyperx-ctl battery` depois de fechar o app ou com ele ocioso)
- [ ] Botão **Atualizar** relê o periférico

## 3. Estado exibido

- [ ] Mouse: firmware, bateria (nível e carga), estágios de DPI com cores, estágio ativo e polling
- [ ] Teclado: firmware, layout e "última aplicada por esta ferramenta" (ou "desconhecida" se nunca aplicada)
- [ ] Cartões da tela Início: modelo, conexão, situação e, no mouse, bateria

## 4. Controles por capacidade (peripheral-control-ui)

- [ ] Teclado: só as abas **Iluminação** e **Manutenção**; nada de DPI, polling, bateria, botões ou macros
- [ ] Mouse pelo cabo: aba **Botões e macros** desabilitada com "só funciona pelo dongle"; **Restaurar botões** também
- [ ] Mouse indisponível: todos os controles de escrita desabilitados com o motivo; últimos valores visíveis

## 5. Operações

### Iluminação
- [ ] Teclado vermelho (`#ff0000`, Estático) → o teclado fica vermelho e o app mostra vermelho como última aplicada
- [ ] Lista de efeitos do mouse: só Estático, Respiração, Ciclo de cores
- [ ] Teclado: Onda com velocidade 5 e cada direção
- [ ] Mouse com "Gravar no mouse": a cor permanece depois de desligar e ligar o mouse; a mensagem diz "gravada no mouse"
- [ ] `#ff00` no campo hex: campo inválido, Aplicar desabilitado

### Desempenho
- [ ] 800, 1600, 3200 com o estágio 2 ativo, gravar: o botão de DPI alterna entre os três; o app relê e mostra os valores
- [ ] 30000 DPI: campo inválido, Aplicar desabilitado, nada enviado
- [ ] Polling 500 Hz aplicado

### Botões e macros (pelo dongle)
- [ ] Voltar → F13: o botão voltar envia F13 (teste em um app que mostre teclas)
- [ ] Alterar o clique esquerdo: Aplicar só habilita após marcar a confirmação
- [ ] Macro Ctrl+C (Pressionar LCtrl, Tocar C, Soltar LCtrl) no Avançar funciona
- [ ] Macro com mais ações que o limite: contador vermelho, Aplicar desabilitado

### Manutenção
- [ ] Restaurar botões e macros (dongle): pede confirmação; Cancelar não envia nada; confirmando, os botões voltam ao padrão
- [ ] Reset de fábrica: a confirmação avisa que DPI, iluminação e botões serão apagados; só envia depois de confirmar
- [ ] Teclado: restaurar iluminação → volta à onda de fábrica

### Retorno
- [ ] Durante uma escrita: "Aplicando…", botões de escrita desabilitados; clicar de novo não inicia outra
- [ ] Sucesso: mensagem de confirmação e valores atualizados

## 6. Janela, bandeja, notificações (desktop-app)

- [ ] Fechar a janela: ela some, o ícone continua na bandeja, conectar o mouse ainda gera notificação
- [ ] Clique direito no ícone: **Abrir**, bateria do mouse (quando disponível) e **Sair**
- [ ] Clique no ícone / **Abrir**: a janela volta
- [ ] **Sair**: o ícone some e o processo encerra (Gerenciador de Tarefas)
- [ ] Notificação ao conectar e ao desconectar o teclado e o mouse (com o app na bandeja)
- [ ] Bateria ≤ 15 % sem carregar: uma notificação; não repete até subir acima de 15 % ou começar a carregar
- [ ] Abrir o app de novo pelo menu Iniciar com ele na bandeja: a janela existente aparece; nenhum segundo ícone
- [ ] Configurações → "Iniciar com o Windows" ligada, reiniciar o Windows: o app inicia na bandeja, sem janela, e já lista os periféricos
- [ ] Desligar a opção: não inicia mais com o Windows

## 7. Convivência

- [ ] App aberto e ocioso: `hyperx-ctl battery` e `hyperx-ctl -d mkw100 light color "#00ff00"` funcionam
- [ ] Abrir o NGENUITY com o app aberto: em até ~10 s aparece o aviso permanente; o app continua utilizável
- [ ] Com o NGENUITY aberto, uma operação que der timeout mostra a dica de fechar o NGENUITY e o NGenuity2Helper; os valores exibidos continuam os últimos lidos
- [ ] Falha de leitura (NGENUITY aberto): o periférico continua listado com o motivo e **Tentar de novo** funciona depois de fechar o NGENUITY
- [ ] Fechar o NGENUITY: o aviso some

## 8. Desinstalação

- [ ] Com "Iniciar com o Windows" ligada, desinstalar pelas Configurações do Windows
- [ ] Os arquivos do app, o atalho do menu Iniciar e a entrada de inicialização (Gerenciador de Tarefas → Inicializar) foram removidos

## Resultados

| Data | Windows | Firmware (kb / dongle / mouse) | Resultado | Observações |
|---|---|---|---|---|
| | | | | |
