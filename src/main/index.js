import { app, shell, BrowserWindow, ipcMain, desktopCapturer, screen, globalShortcut } from 'electron'
import { join } from 'path'
import { writeFileSync, mkdirSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import Database from 'better-sqlite3'
import sharp from 'sharp'
import Tesseract from 'tesseract.js'

const { scanPrices } = require('./scanner')

// ─── БД ────────────────────────────────────────────────────────────
let db

function initDB() {
  const dataDir = join(app.getPath('userData'), 'data')
  mkdirSync(dataDir, { recursive: true })
  db = new Database(join(dataDir, 'prices.db'))
  db.exec(`
    CREATE TABLE IF NOT EXISTS price_history (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      item_name TEXT    NOT NULL,
      price     INTEGER NOT NULL,
      timestamp INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS watched_items (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT    NOT NULL UNIQUE,
      min_profit    INTEGER NOT NULL DEFAULT 500,
      max_buy_price INTEGER NOT NULL DEFAULT 999999,
      enabled       INTEGER NOT NULL DEFAULT 1
    );
  `)
  console.log('БД инициализирована')
}

function savePrices(itemName, prices) {
  const insert = db.prepare('INSERT INTO price_history (item_name, price, timestamp) VALUES (?, ?, ?)')
  const now = Date.now()
  db.transaction((list) => { for (const p of list) insert.run(itemName, p, now) })(prices)
}

function getPrices(itemName, limit = 100) {
  return db.prepare(
    'SELECT price, timestamp FROM price_history WHERE item_name = ? ORDER BY timestamp DESC LIMIT ?'
  ).all(itemName, limit)
}

function getWatchedItems() {
  return db.prepare('SELECT * FROM watched_items WHERE enabled = 1').all()
}

function addWatchedItem(name, minProfit, maxBuyPrice) {
  db.prepare('INSERT OR REPLACE INTO watched_items (name, min_profit, max_buy_price) VALUES (?, ?, ?)')
    .run(name, minProfit, maxBuyPrice)
}

function calcProfit(buyPrice, sellPrice) {
  return Math.floor(sellPrice * 0.95) - buyPrice
}

// ─── ЗАХВАТ ЭКРАНА ─────────────────────────────────────────────────
async function captureGameWindow() {
  const tmpDir = join(app.getPath('userData'), 'tmp')
  mkdirSync(tmpDir, { recursive: true })

  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width, height }
  })

  const gameWindow = sources.find(s =>
    s.name.toLowerCase().includes('stalcraft') ||
    s.name.toLowerCase().includes('exbo')
  )

  if (!gameWindow) {
    console.error('Окно не найдено. Доступные:', sources.map(s => s.name))
    return { error: 'not_found', windows: sources.map(s => s.name) }
  }

  const imgBuffer = gameWindow.thumbnail.toPNG()
  const tmpPath = join(tmpDir, 'screenshot.png')
  writeFileSync(tmpPath, imgBuffer)

  return {
    path: tmpPath,
    width:  gameWindow.thumbnail.getSize().width,
    height: gameWindow.thumbnail.getSize().height,
  }
}

// ─── OCR ───────────────────────────────────────────────────────────
let ZONES = {
  itemNames:   { x: 680, y: 300, w: 200, h: 290 },
  buyoutPrice: { x: 960, y: 300, w: 110, h: 290 },
}

async function ocrZone(imagePath, zone) {
  const croppedPath = imagePath.replace('.png', `_crop_${zone.x}.png`)
  await sharp(imagePath)
    .extract({ left: zone.x, top: zone.y, width: zone.w, height: zone.h })
    .greyscale()
    .normalize()
    .toFile(croppedPath)

  const result = await Tesseract.recognize(croppedPath, 'rus', {
    tessedit_char_whitelist: '0123456789 \n',
  })
  return result.data.text
}

function parsePrices(rawText) {
  return (rawText.match(/\d[\d\s]*/g) || [])
    .map(n => parseInt(n.replace(/\s/g, ''), 10))
    .filter(n => !isNaN(n) && n > 0)
}

async function recognizePrices(imagePath) {
  const text = await ocrZone(imagePath, ZONES.buyoutPrice)
  const prices = parsePrices(text)
  console.log('Цены:', prices)
  return prices
}

// ─── ОКНО ──────────────────────────────────────────────────────────
function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    show: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ─── СТАРТ ─────────────────────────────────────────────────────────
app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.electron')
  initDB()

  // Глобальные хоткеи — работают пока игра в фокусе
globalShortcut.register('F8', async () => {
  console.log('F8 нажат — делаем скриншот')
  const result = await captureGameWindow()
  if (result && !result.error) {
    // Отправляем скриншот в Vue
    BrowserWindow.getAllWindows()[0]?.webContents.send('screenshot-taken', result)
    // Сразу распознаём цены
    const prices = await recognizePrices(result.path)
    BrowserWindow.getAllWindows()[0]?.webContents.send('prices-recognized', prices)
  }
})

globalShortcut.register('F9', () => {
  console.log('F9 — показать/скрыть окно бота')
  const win = BrowserWindow.getAllWindows()[0]
  if (win) {
    win.isVisible() ? win.hide() : win.show()
  }
})

app.on('will-quit', () => globalShortcut.unregisterAll())

  app.on('browser-window-created', (_, w) => optimizer.watchWindowShortcuts(w))

  ipcMain.handle('capture-screen',    async ()             => captureGameWindow())
  ipcMain.handle('recognize-prices',  async (_, path)      => recognizePrices(path))
  ipcMain.handle('get-prices',        async (_, name)      => getPrices(name))
  ipcMain.handle('save-prices',       async (_, name, p)   => savePrices(name, p))
  ipcMain.handle('get-watched',       async ()             => getWatchedItems())
  ipcMain.handle('add-watched',       async (_, n, mp, mb) => addWatchedItem(n, mp, mb))
  ipcMain.handle('calc-profit',       async (_, buy, sell) => calcProfit(buy, sell))
  ipcMain.handle('set-zones',         async (_, zones)     => { ZONES = zones })
  ipcMain.handle('scan-prices',       async ()             => scanPrices())

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})