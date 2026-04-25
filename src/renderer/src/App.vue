<template>
  <div class="app">
    <h1>Stalcraft Bot</h1>

    <div class="hotkeys">
      <div class="hotkey"><kbd>F8</kbd> Скриншот + OCR</div>
      <div class="hotkey"><kbd>F9</kbd> Скрыть/показать окно</div>
    </div>

    <div class="section">
      <h2>Статус</h2>
      <div v-if="lastAction" class="status">{{ lastAction }}</div>

      <div v-if="screenshot" class="result">
        <p>✓ {{ screenshot.width }}x{{ screenshot.height }} px</p>
        <img :src="`file://${screenshot.path}`"
             style="max-width:100%; margin-top:8px; border-radius:4px;" />
      </div>

      <div v-if="prices.length" class="prices">
        <h3>Распознанные цены:</h3>
        <div v-for="p in prices" :key="p" class="price-item">
          {{ p.toLocaleString('ru') }} руб.
        </div>
      </div>
    </div>

    <div class="section">
      <h2>Ручной тест (2й монитор)</h2>
      <button @click="testCapture" :disabled="loading">
        {{ loading ? 'Захватываем...' : 'Сделать скриншот' }}
      </button>
      <div v-if="error" class="error">{{ error }}</div>
      <div v-if="windows.length" class="windows-list">
        <div v-for="w in windows" :key="w" class="window-item">{{ w }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const loading    = ref(false)
const error      = ref('')
const screenshot = ref(null)
const prices     = ref([])
const windows    = ref([])
const lastAction = ref('Ожидание... Нажми F8 в игре')

onMounted(() => {
  // Слушаем события от хоткеев
  window.electronAPI.onScreenshot((data) => {
    screenshot.value = data
    lastAction.value = `Скриншот: ${data.width}x${data.height}`
  })

  window.electronAPI.onPrices((data) => {
    prices.value = data
    lastAction.value = `Распознано цен: ${data.length}`
  })
})

async function testCapture() {
  loading.value = true
  error.value = ''
  prices.value = []
  windows.value = []

  try {
    const result = await window.electronAPI.captureScreen()
    if (!result) { error.value = 'Нет ответа'; return }
    if (result.error === 'not_found') {
      error.value = 'Stalcraft не найден'
      windows.value = result.windows
      return
    }
    screenshot.value = result
    lastAction.value = `Скриншот ${result.width}x${result.height}`
    const recognized = await window.electronAPI.recognizePrices(result.path)
    prices.value = recognized
  } catch (e) {
    error.value = `Ошибка: ${e.message}`
  } finally {
    loading.value = false
  }
}
</script>

<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #1a1a2e; color: #eee; font-family: sans-serif; }
.app { padding: 20px; max-width: 900px; margin: 0 auto; }
h1 { color: #e94560; margin-bottom: 16px; font-size: 20px; }
h2 { color: #aaa; margin-bottom: 10px; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; }

.hotkeys { display: flex; gap: 12px; margin-bottom: 16px; }
.hotkey { background: #16213e; padding: 8px 14px; border-radius: 6px; font-size: 13px; }
kbd { background: #e94560; color: white; padding: 2px 7px; border-radius: 3px; font-size: 12px; margin-right: 6px; }

.section { background: #16213e; border-radius: 8px; padding: 16px; margin-bottom: 12px; }
.status { color: #69db7c; font-size: 14px; margin-bottom: 10px; }
.error { color: #ff6b6b; margin-top: 8px; font-size: 14px; }
.result { margin-top: 10px; color: #69db7c; font-size: 13px; }

button { background: #e94560; color: white; border: none; padding: 10px 20px;
         border-radius: 6px; cursor: pointer; font-size: 14px; margin-bottom: 10px; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
button:hover:not(:disabled) { filter: brightness(1.15); }

.windows-list { margin-top: 8px; }
.window-item { background: #0f3460; padding: 6px 10px; border-radius: 4px;
               margin-bottom: 4px; font-size: 12px; font-family: monospace; }
.prices h3 { color: #aaa; font-size: 11px; text-transform: uppercase; margin-bottom: 8px; }
.price-item { color: #ffd43b; font-size: 15px; padding: 3px 0; }
</style>