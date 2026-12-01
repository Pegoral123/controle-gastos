import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
  type IpcMainInvokeEvent,
  type WebPreferences
} from 'electron'
import type { QuickEntry, QuickResult } from '@shared/api'
import { todayIso } from '@shared/dates'
import { createStorage } from './storage/store'

// Igual ao appId do electron-builder.yml (o instalador grava esse ID no atalho do Menu Iniciar).
// Trocado na 1.2.2: o ID antigo ficou associado no Windows ao electron.exe do modo dev (ícone errado
// na barra de tarefas) e um ID novo começa sem nada guardado.
const APP_ID = 'br.jhonathan.controledegastos.app'
const SHORTCUT = 'CommandOrControl+Alt+G'
const SHORTCUT_LABEL = 'Ctrl+Alt+G'
const isDev = !app.isPackaged
const startHidden = process.argv.includes('--hidden')

// Interface sempre em português (datas dd/mm/aaaa nos campos de data, mesmo com Windows em inglês).
app.commandLine.appendSwitch('lang', 'pt-BR')

// Em desenvolvimento os dados ficam em outra pasta: testar (até corromper o JSON de propósito)
// nunca encosta nos dados reais do app instalado.
const dataDir = path.join(app.getPath('userData'), isDev ? 'data-dev' : 'data')

let mainWindow: BrowserWindow | null = null
let quickWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let flushed = false
let shortcutRegistered = false
let trayHintShown = false

if (!app.requestSingleInstanceLock()) {
  // Já existe uma instância aberta: ela é avisada pelo evento 'second-instance'.
  app.quit()
} else {
  start()
}

function start(): void {
  const storage = createStorage(dataDir)

  // O Windows agrupa a barra de tarefas pelo AppUserModelID e guarda, para cada ID, o atalho fixado e o
  // ícone. Em desenvolvimento quem roda é o electron.exe: com o mesmo ID, um atalho fixado no dev passava
  // a valer para o app de verdade (ícone do Electron ou em branco). Por isso o dev tem um ID só dele.
  const appUserModelId = isDev ? `${APP_ID}.dev` : APP_ID
  app.setAppUserModelId(appUserModelId)
  if (!isDev) Menu.setApplicationMenu(null)

  const resource = (name: string): string => path.join(app.getAppPath(), 'resources', name)
  // ícone do gato: no Windows o .ico (16 a 256 px, nítido em qualquer escala); fora dele, PNG
  const win = process.platform === 'win32'
  const appIcon = (): Electron.NativeImage =>
    nativeImage.createFromPath(resource(win ? 'icon.ico' : 'icon.png'))
  // mesmo fundo do tema escolhido (--bg), para a janela não piscar ao abrir
  const bg = (): string => {
    const t = storage.current()?.settings.theme
    return t === 'light' ? '#faf9fc' : t === 'dark' ? '#07050b' : '#13111a'
  }
  // Barra de tarefas do Windows: no zip portátil não há atalho no Menu Iniciar ligado ao ID; a janela
  // diz qual ícone, nome e comando usar (é o que o Windows grava ao fixar na barra). Na versão de um
  // .exe só, o .exe de verdade é PORTABLE_EXECUTABLE_FILE (o processo roda numa pasta temporária).
  const taskbarDetails = (w: BrowserWindow): void => {
    if (!win) return
    if (!app.isPackaged) {
      w.setAppDetails({ appId: appUserModelId, appIconPath: resource('icon.ico'), appIconIndex: 0 })
      return
    }
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
    w.setAppDetails({
      appId: appUserModelId,
      appIconPath: exe,
      appIconIndex: 0,
      relaunchCommand: `"${exe}"`,
      relaunchDisplayName: 'Controle de Gastos'
    })
  }

  const webPreferences = (): WebPreferences => ({
    preload: path.join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    spellcheck: true
  })

  function harden(win: BrowserWindow): void {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e, url) => {
      const allowed = process.env['ELECTRON_RENDERER_URL'] ?? 'file://'
      if (!url.startsWith(allowed)) e.preventDefault()
    })
    win.webContents.session.setSpellCheckerLanguages(['pt-BR'])
  }

  function loadRenderer(win: BrowserWindow, hash: string): void {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (isDev && devUrl) void win.loadURL(`${devUrl}#${hash}`)
    else void win.loadFile(path.join(__dirname, '../renderer/index.html'), { hash })
  }

  const closeToTray = (): boolean => storage.current()?.settings.closeToTray ?? true

  function showMain(navigateTo?: string): void {
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow()
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    if (navigateTo) mainWindow.webContents.send('app:navigate', navigateTo)
  }

  function showTrayHint(): void {
    if (trayHintShown || !Notification.isSupported()) return
    trayHintShown = true
    new Notification({
      title: 'Controle de Gastos continua aberto',
      body: `Ele fica na bandeja do sistema. ${SHORTCUT_LABEL} abre o lançamento rápido.`,
      icon: appIcon(),
      silent: true
    }).show()
  }

  function createMainWindow(): void {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 840,
      minWidth: 400,
      minHeight: 560,
      show: false,
      title: 'Controle de Gastos',
      icon: appIcon(),
      backgroundColor: bg(),
      autoHideMenuBar: true,
      webPreferences: webPreferences()
    })
    harden(mainWindow)
    taskbarDetails(mainWindow)
    mainWindow.once('ready-to-show', () => {
      if (!startHidden) mainWindow?.show()
    })
    mainWindow.on('close', (e) => {
      if (quitting && flushed) return
      e.preventDefault()
      if (!quitting && closeToTray()) {
        mainWindow?.hide()
        showTrayHint()
        return
      }
      // Fechar sem bandeja = sair do app (passando pelo flush em before-quit).
      app.quit()
    })
    mainWindow.on('closed', () => {
      mainWindow = null
    })
    loadRenderer(mainWindow, '/')
  }

  function openQuickWindow(): void {
    if (quickWindow && !quickWindow.isDestroyed()) {
      quickWindow.show()
      quickWindow.focus()
      return
    }
    if (!mainWindow) createMainWindow() // a janela principal é quem aplica os lançamentos
    quickWindow = new BrowserWindow({
      width: 480,
      height: 680,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: 'Lançamento rápido',
      icon: appIcon(),
      backgroundColor: bg(),
      autoHideMenuBar: true,
      webPreferences: webPreferences()
    })
    harden(quickWindow)
    quickWindow.once('ready-to-show', () => quickWindow?.show())
    quickWindow.on('closed', () => {
      quickWindow = null
    })
    loadRenderer(quickWindow, '/rapido')
  }

  function createTray(): void {
    // tray.png tem 16 px; o Electron pega tray@2x.png (32 px) sozinho em telas com escala 200%
    tray = new Tray(nativeImage.createFromPath(resource(win ? 'icon.ico' : 'tray.png')))
    tray.setToolTip('Controle de Gastos')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Abrir Controle de Gastos', click: () => showMain() },
        { label: `Lançamento rápido (${SHORTCUT_LABEL})`, click: () => openQuickWindow() },
        { type: 'separator' },
        { label: 'Sair', click: () => app.quit() }
      ])
    )
    tray.on('click', () => showMain())
  }

  /** Pede ao renderer para gravar o que estiver pendente (debounce) e espera até 2,5 s. */
  function requestFlush(): Promise<void> {
    const wc = mainWindow?.webContents
    if (!wc || wc.isDestroyed()) return Promise.resolve()
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        ipcMain.removeListener('app:flushed', done)
        resolve()
      }
      const timer = setTimeout(done, 2500)
      ipcMain.once('app:flushed', done)
      wc.send('app:flush-request')
    })
  }

  // ---------- IPC ----------
  const fromMain = (e: IpcMainInvokeEvent): boolean =>
    !!mainWindow && e.sender === mainWindow.webContents

  ipcMain.handle('db:load', () => storage.load())
  ipcMain.handle('db:save', (e, db: unknown) => {
    // Só a janela principal grava. A janela rápida manda lançamentos por 'quick:submit'.
    if (!fromMain(e)) return { ok: false, message: 'Gravação recusada: origem inválida.' }
    return storage.save(db)
  })
  ipcMain.on('db:saveSync', (e, db: unknown) => {
    e.returnValue =
      mainWindow && e.sender === mainWindow.webContents
        ? storage.save(db)
        : { ok: false, message: 'Gravação recusada: origem inválida.' }
  })
  ipcMain.handle('db:peek', () => storage.current())

  ipcMain.handle('backups:list', () => storage.listBackups())
  ipcMain.handle('backups:restore', (e, fileName: unknown) => {
    if (!fromMain(e) || typeof fileName !== 'string') {
      return { ok: false, reason: 'invalid', message: 'Pedido inválido.' }
    }
    return storage.restore(fileName)
  })
  ipcMain.handle('backups:openFolder', async () => {
    await shell.openPath(storage.backupsDir)
  })

  ipcMain.handle('transfer:exportJson', async () => {
    const content = storage.exportContent()
    if (!content || !mainWindow) return { ok: false }
    const r = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar backup completo',
      defaultPath: path.join(app.getPath('documents'), `financas-backup-${todayIso()}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false }
    fs.writeFileSync(r.filePath, content, 'utf8')
    return { ok: true, path: r.filePath }
  })

  ipcMain.handle('transfer:importJson', async (e) => {
    if (!fromMain(e) || !mainWindow) return { ok: false, reason: 'cancelled' }
    const r = await dialog.showOpenDialog(mainWindow, {
      title: 'Importar backup',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    const file = r.filePaths[0]
    if (r.canceled || !file) return { ok: false, reason: 'cancelled' }
    if (fs.statSync(file).size > 50 * 1024 * 1024) {
      return {
        ok: false,
        reason: 'invalid',
        message: 'Arquivo grande demais para ser um backup do app.'
      }
    }
    return storage.importContent(fs.readFileSync(file, 'utf8'))
  })

  ipcMain.handle('transfer:exportCsv', async (_e, content: unknown, defaultName: unknown) => {
    if (typeof content !== 'string' || typeof defaultName !== 'string' || !mainWindow) {
      return { ok: false }
    }
    const r = await dialog.showSaveDialog(mainWindow, {
      title: 'Exportar CSV',
      defaultPath: path.join(app.getPath('documents'), path.basename(defaultName)),
      filters: [{ name: 'CSV (Excel)', extensions: ['csv'] }]
    })
    if (r.canceled || !r.filePath) return { ok: false }
    fs.writeFileSync(r.filePath, '﻿' + content, 'utf8') // BOM: o Excel reconhece os acentos
    return { ok: true, path: r.filePath }
  })

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    dataPath: dataDir,
    isDev,
    platform: process.platform,
    shortcut: SHORTCUT_LABEL,
    shortcutRegistered
  }))
  // A versão portátil roda de uma pasta temporária que muda a cada abertura: o login precisa
  // apontar para o .exe de verdade (PORTABLE_EXECUTABLE_FILE, definido pelo electron-builder).
  // Ler e gravar com o mesmo caminho e argumentos, senão o Windows não reconhece o registro.
  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE
  const loginItem = portableExe ? { path: portableExe, args: ['--hidden'] } : { args: ['--hidden'] }
  ipcMain.handle('app:getLaunchAtLogin', () => app.getLoginItemSettings(loginItem).openAtLogin)
  ipcMain.handle('app:setLaunchAtLogin', (_e, enabled: unknown) => {
    // Em desenvolvimento não registra (registraria o electron.exe de dev no login).
    if (!isDev && typeof enabled === 'boolean') {
      app.setLoginItemSettings({ openAtLogin: enabled, ...loginItem })
    }
    return app.getLoginItemSettings(loginItem).openAtLogin
  })

  let quickSeq = 0
  ipcMain.handle('quick:submit', (_e, entry: QuickEntry): Promise<QuickResult> => {
    const wc = mainWindow?.webContents
    if (!wc || wc.isDestroyed() || typeof entry !== 'object' || entry === null) {
      return Promise.resolve({ ok: false, message: 'O app principal não está pronto.' })
    }
    const requestId = ++quickSeq
    return new Promise((resolve) => {
      const onResult = (_ev: unknown, msg: { requestId: number; result: QuickResult }): void => {
        if (msg?.requestId !== requestId) return
        clearTimeout(timer)
        ipcMain.removeListener('quick:result', onResult)
        resolve(msg.result)
      }
      const timer = setTimeout(() => {
        ipcMain.removeListener('quick:result', onResult)
        resolve({ ok: false, message: 'O app principal não respondeu. Tente de novo.' })
      }, 4000)
      ipcMain.on('quick:result', onResult)
      wc.send('quick:add', { requestId, entry })
    })
  })
  ipcMain.on('quick:close', () => quickWindow?.close())

  // ---------- ciclo de vida ----------
  app.on('second-instance', () => showMain())

  app.on('before-quit', (e) => {
    quitting = true
    if (flushed || !mainWindow || mainWindow.isDestroyed()) {
      flushed = true
      return
    }
    e.preventDefault()
    void requestFlush().finally(() => {
      flushed = true
      app.quit()
    })
  })

  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('window-all-closed', () => {
    if (quitting) app.quit()
  })

  void app.whenReady().then(() => {
    createMainWindow()
    createTray()
    shortcutRegistered = globalShortcut.register(SHORTCUT, openQuickWindow)
  })
}
