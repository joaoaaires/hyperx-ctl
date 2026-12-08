# Protocolo HID — NGENUITY 2.39 (notas de engenharia reversa)

Documentação escrita por nós a partir da análise do instalador `HyperX_NGENUITY_Installer_2.39.0.0.exe`,
para interoperabilidade com hardware próprio. Nenhum código ou binário da HyperX/HP é redistribuído aqui.

## Como reproduzir

```bash
python3 -I tools/extract_installer.py refs/HyperX_NGENUITY_Installer_2.39.0.0.exe re/installer
tools/decompile.sh            # requer .NET SDK + `dotnet tool install -g ilspycmd`
```

## Inventário do instalador

| Item | Tipo | Observação |
|---|---|---|
| `HyperX_NGENUITY_Installer_2.39.0.0.exe` | PE32 .NET | Bootstrapper; carrega 4 ZIPs embutidos (ZIP64) |
| `payload_03` → `Setup_2.39.0.0_x64.msix` (+ scale-*.msix) | MSIX | App UWP |
| `NGenuity2.exe` / `NGenuity2.dll` (19 MB) | **.NET Native (AOT)** | UI; código de máquina, **não decompilável** com ILSpy |
| `Assets/Native/NGenuity2Helper.exe` | **.NET gerenciado** | Processo *full-trust* que fala HID com os dispositivos — **fonte principal** |
| `Assets/Native/GeneralHelper/NGenuity2GeneralHelper.exe` | .NET gerenciado | Wrapper `hid.dll` (`HidD_SetFeature`, `HidD_GetFeature`, …) |
| `Assets/Native/{PulsefireHaste2CoreWireless,Haste2WirelessFWUpdate,HasteWirelessUpdater}/FWUpdater.dll` | nativo | Atualização de firmware (Primax) — **fora de escopo, não usar** |
| `Assets/Native/hidapitester.exe` | nativo | Ferramenta de teste HID incluída pela própria HyperX |

O `AppxManifest.xml` não declara `DeviceCapability` HID; todo acesso HID passa pelo `NGenuity2Helper.exe`
(extensão `windows.fullTrustProcess`).

## Classes relevantes no `NGenuity2Helper` descompilado

| Dispositivo | Arquivos |
|---|---|
| Alloy MKW100 | `NGenuity2.Devices.Keyboard/KeyboardAlloyMKW100.cs`, `NGenuity2.Devices.Keyboard.MKW100/CMDKBAlloyMKW100*.cs` |
| Pulsefire Haste 2 Wireless | `NGenuity2.Devices.Universals.Mouses/MousePulsefireHaste2Wireless*.cs`, `NGenuity2.Devices.Universals.{Commands,Commons,Models}/*` (protocolo "Universal") |
| Enumeração | `NGenuity2.Devices/HyperXCenter.cs` (casamento por caminho `HID#VID_xxxx&PID_xxxx&MI_xx`) |

## Arquivos por dispositivo

- [alloy-mkw100.md](alloy-mkw100.md) — relatórios *feature* de 65 bytes, protocolo proprietário por páginas.
- [pulsefire-haste2-wireless.md](pulsefire-haste2-wireless.md) — protocolo "Universal" HyperX, relatórios *output* de 64 bytes com ACK.

## Nível de confiança

- **Estático (confirmado no código):** VID/PID, interfaces, layout de bytes, IDs de comando, sequências.
- **A confirmar com captura USB (seção 3 das tarefas):** marcado com ⚠️ nos documentos.
