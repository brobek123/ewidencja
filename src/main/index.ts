import { app, shell, dialog, BrowserWindow } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { initDb } from './db'
import { registerIpc } from './ipc'

function resolveIcon(): string | undefined {
  const candidates = [
    join(process.resourcesPath || '', 'icon.png'),
    join(app.getAppPath(), 'build/icon.png'),
    join(process.cwd(), 'build/icon.png')
  ]
  return candidates.find((c) => c && existsSync(c))
}

function createWindow(): void {
  const iconPath = resolveIcon()
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    title: 'Ewidencja Czasu Pracy',
    backgroundColor: '#f1f5f9',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Druga kopia programu pisalaby do tej samej bazy i nadpisywala zmiany -
// dlatego zamiast nowego okna aktywujemy to, ktore juz dziala.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(async () => {
    try {
      await initDb()
    } catch (err) {
      dialog.showErrorBox(
        'Nie udało się otworzyć bazy danych',
        'Program nie może uruchomić się poprawnie.\n\nSzczegóły: ' + String(err)
      )
      app.quit()
      return
    }
    registerIpc()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
