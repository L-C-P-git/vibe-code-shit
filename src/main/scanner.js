const screenshot = require('screenshot-desktop')
const sharp = require('sharp')
const Tesseract = require('tesseract.js')

async function scanPrices() {
  try {
    // 📸 делаем скрин
    const img = await screenshot({ format: 'png' })

    // ✂️ ВАЖНО: тут надо подобрать координаты под твой экран
    const cropped = await sharp(img)
      .extract({
        left: 1100,  // 👈 подгони под колонку "Цена выкупа"
        top: 350,
        width: 400,
        height: 700
      })
      .resize(2) // увеличиваем
      .grayscale()
      .threshold(150)
      .toBuffer()

    // 🔤 OCR (ТОЛЬКО ЦИФРЫ)
    const { data: { text } } = await Tesseract.recognize(cropped, 'eng', {
      tessedit_char_whitelist: '0123456789'
    })

    // 🧠 парсинг
    const prices = text
      .split('\n')
      .map(line => parseInt(line.replace(/\D/g, '')))
      .filter(n => !isNaN(n))

    console.log('RAW OCR:\n', text)
    console.log('PARSED:', prices)

    return prices

  } catch (err) {
    console.error('SCAN ERROR:', err)
    return []
  }
}

module.exports = { scanPrices }