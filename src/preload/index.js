import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('electronAPI', {
      captureScreen:   ()                   => ipcRenderer.invoke('capture-screen'),
      recognizePrices: (imagePath)          => ipcRenderer.invoke('recognize-prices', imagePath),
      getPrices:       (itemName)           => ipcRenderer.invoke('get-prices', itemName),
      savePrices:      (itemName, prices)   => ipcRenderer.invoke('save-prices', itemName, prices),
      getWatched:      ()                   => ipcRenderer.invoke('get-watched'),
      addWatched:      (n, mp, mb)          => ipcRenderer.invoke('add-watched', n, mp, mb),
      calcProfit:      (buy, sell)          => ipcRenderer.invoke('calc-profit', buy, sell),
      setZones:        (zones)              => ipcRenderer.invoke('set-zones', zones),
      onScreenshot:    (cb)                 => ipcRenderer.on('screenshot-taken', (_, data) => cb(data)),
      onPrices:        (cb)                 => ipcRenderer.on('prices-recognized', (_, data) => cb(data)),
})
  } catch (error) {
    console.error(error)
  }
}