import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, Tray } from 'electron';
import { enumerateHid, openDevice, type DiscoveredDevice } from '../../devices/discovery.js';
import type { ServiceContext } from '../../services/context.js';
import { getDeviceState } from '../../services/snapshot.js';
import { CHARGE_LABEL, STATUS_LABEL } from '../../services/snapshot-types.js';
import { fileStateStore } from '../../state.js';
import { API_METHODS, EVENT_CHANNEL, channel, type AppEvent, type Settings } from '../shared/ipc.js';
import { createHandlers, type SettingsStore } from './handlers.js';
import { DeviceMonitor, type MonitorEvent } from './monitor.js';
import { NgenuityDetector } from './ngenuity.js';
import { Notifier } from './notifications.js';
import { DeviceQueue } from './queue.js';
import tray1x from '../../../resources/tray.png?asset';
import tray2x from '../../../resources/tray@2x.png?asset';

const APP_NAME = 'hyperx-ctl Desktop';
/** Registry value name of the login item; the NSIS uninstaller removes the same name. */
const LOGIN_ITEM_NAME = 'hyperx-ctl Desktop';
const here = import.meta.dirname;
const startHidden = process.argv.includes('--hidden');
const smokeMode = !!process.env.HYPERX_SMOKE;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  run();
}

function run(): void {
  let win: BrowserWindow | null = null;
  let tray: Tray | null = null;
  let quitting = false;

  const state = fileStateStore(); // same file as the CLI: "last applied lighting" is shared
  const queue = new DeviceQueue();
  const context = (device: DiscoveredDevice): ServiceContext => ({
    device,
    open: () => openDevice(device, { dryRun: false }),
    timeoutMs: 1000,
    dryRun: false,
    state,
  });
  const monitor = new DeviceMonitor({ enumerate: enumerateHid, readState: (d) => getDeviceState(context(d)), queue });

  const send = (e: AppEvent) => {
    if (win && !win.isDestroyed()) win.webContents.send(EVENT_CHANNEL, e);
  };

  const ngenuity = new NgenuityDetector((running, processes) => {
    monitor.setNgenuityRunning(running);
    send({ type: 'ngenuity-running', running, processes });
  });

  const handlers = createHandlers({ monitor, queue, context, settings: loginSettings(), ngenuityRunning: () => ngenuity.running });
  for (const m of API_METHODS) {
    ipcMain.handle(channel(m), (_e, ...args: unknown[]) => (handlers[m] as (...a: unknown[]) => unknown)(...args));
  }

  const notifier = new Notifier(({ title, body }) => {
    if (Notification.isSupported()) new Notification({ title, body, icon: nativeImage.createFromPath(tray2x) }).show();
  });

  monitor.on((e: MonitorEvent) => {
    if (e.type === 'attached') send({ type: 'device-attached', snapshot: e.snapshot });
    else if (e.type === 'detached') send({ type: 'device-detached', id: e.id, model: e.model });
    else if (e.type === 'updated') send({ type: 'device-updated', snapshot: e.snapshot });
    notifier.handle(e);
    updateTray();
  });

  function showWindow(): void {
    if (!win || win.isDestroyed()) win = createWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  function createWindow(): BrowserWindow {
    const w = new BrowserWindow({
      width: 1040,
      height: 720,
      minWidth: 760,
      minHeight: 520,
      show: false,
      title: APP_NAME,
      icon: nativeImage.createFromPath(tray2x),
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(here, '../preload/index.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    w.on('close', (e) => {
      if (quitting || smokeMode) return;
      e.preventDefault(); // closing the window keeps the app in the tray
      w.hide();
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(process.env.ELECTRON_RENDERER_URL);
    else void w.loadFile(join(here, '../renderer/index.html'));
    if (smokeMode) smoke(w);
    else w.once('ready-to-show', () => w.show());
    return w;
  }

  function trayIcon() {
    const img = nativeImage.createFromPath(tray1x);
    img.addRepresentation({ scaleFactor: 2, buffer: readFileSync(tray2x) });
    return img;
  }

  function updateTray(): void {
    if (!tray) return;
    const items: Electron.MenuItemConstructorOptions[] = [{ label: 'Abrir', click: showWindow }, { type: 'separator' }];
    const mice = monitor.snapshots().filter((s) => s.kind === 'mouse');
    for (const m of mice) {
      const label = m.battery
        ? `Mouse: ${m.battery.level}% (${CHARGE_LABEL[m.battery.state]})${m.status === 'ok' ? '' : ` — ${STATUS_LABEL[m.status]}`}`
        : `Mouse: ${STATUS_LABEL[m.status]}`;
      items.push({ label, enabled: false });
    }
    if (mice.length === 0) items.push({ label: 'Mouse não conectado', enabled: false });
    items.push({ type: 'separator' }, { label: 'Sair', click: () => app.quit() });
    tray.setContextMenu(Menu.buildFromTemplate(items));
    const battery = mice.find((m) => m.battery)?.battery;
    tray.setToolTip(battery ? `${APP_NAME} — mouse ${battery.level}%` : APP_NAME);
  }

  app.on('second-instance', () => showWindow());
  // Keep running in the tray when the window is closed (default would quit).
  app.on('window-all-closed', () => undefined);
  app.on('activate', () => showWindow());

  app.on('before-quit', () => {
    quitting = true;
    ngenuity.stop();
    queue.clear();
    void monitor.stop();
    tray?.destroy();
    tray = null;
  });

  void app.whenReady().then(async () => {
    app.setAppUserModelId('com.hyperx-ctl.desktop');
    if (!smokeMode) {
      try {
        tray = new Tray(trayIcon());
        tray.on('click', showWindow);
        updateTray();
      } catch (err) {
        // never let a missing icon keep the app from starting (window and monitor still work)
        console.error('tray:', err);
        tray = null;
      }
    }
    // First enumeration before notifications: starting the app does not announce every device.
    await monitor.tick();
    notifier.enabled = !smokeMode;
    monitor.start();
    ngenuity.start();
    if (!startHidden) showWindow();
  });
}

/** Start with Windows, straight to the tray (--hidden). */
function loginSettings(): SettingsStore {
  const opts = { args: ['--hidden'], name: LOGIN_ITEM_NAME };
  return {
    get: (): Settings => ({ openAtLogin: app.getLoginItemSettings(opts).openAtLogin }),
    set: (s: Settings): Settings => {
      app.setLoginItemSettings({ ...opts, openAtLogin: s.openAtLogin });
      return { openAtLogin: app.getLoginItemSettings(opts).openAtLogin };
    },
  };
}

/**
 * HYPERX_SMOKE=1: loads the renderer without showing the window, prints what the page sees
 * (Node not exposed, bridge present, devices listed) and quits. Used to verify builds.
 */
function smoke(win: BrowserWindow): void {
  win.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, Number(process.env.HYPERX_SMOKE_WAIT ?? 3000)));
    const report = await win.webContents.executeJavaScript(`(async () => {
      const list = await window.hyperx.listDevices();
      return {
        require: typeof window.require,
        process: typeof window.process,
        hyperx: Object.keys(window.hyperx).sort(),
        devices: list.ok ? list.value.devices.map((d) => ({ id: d.id, status: d.status, firmware: d.firmware, battery: d.battery, performance: d.performance })) : list.error,
        text: (document.getElementById('root')?.innerText ?? '').slice(0, 400),
      };
    })()`);
    process.stdout.write('SMOKE ' + JSON.stringify(report) + '\n');
    app.exit(0);
  });
}
