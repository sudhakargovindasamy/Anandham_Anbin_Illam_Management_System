const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024
const MAX_RECEIPT_DATA_URL_BYTES = 240 * 1024

export const BILL_CATEGORIES = [
  { value: 'VEGETABLES', label: 'Vegetables' },
  { value: 'FLOUR_GRAINS', label: 'Flour & Grains' },
  { value: 'MASALA_SPICES', label: 'Masala & Spices' },
  { value: 'GROCERIES', label: 'Groceries' },
  { value: 'DAIRY_BEVERAGES', label: 'Dairy & Beverages' },
  { value: 'GAS_UTILITIES', label: 'Gas & Utilities' },
  { value: 'OTHER', label: 'Other' },
]

const CATEGORY_KEYWORDS = [
  {
    category: 'VEGETABLES',
    keywords: [
      'vegetable',
      'vegetables',
      'veggie',
      'tomato',
      'onion',
      'potato',
      'carrot',
      'cabbage',
      'spinach',
      'coriander',
      'beans',
      'brinjal',
      'garlic',
      'greens',
      'fruit',
      'mandi',
      'sabzi',
      'காய்கறி',
      'வெங்காயம்',
      'தக்காளி',
      'உருளை',
      'கீரை',
      'கேரட்',
      'கத்திரி',
    ],
  },
  {
    category: 'FLOUR_GRAINS',
    keywords: [
      'flour',
      'atta',
      'wheat',
      'rice',
      'basmati',
      'ponni',
      'maida',
      'rava',
      'semolina',
      'dal',
      'lentil',
      'grains',
      'poha',
      'oats',
      'மாவு',
      'அரிசி',
      'கோதுமை',
      'பருப்பு',
      'ரவை',
      'மைதா',
    ],
  },
  {
    category: 'MASALA_SPICES',
    keywords: [
      'masala',
      'spice',
      'spices',
      'turmeric',
      'chilli',
      'chili',
      'cumin',
      'jeera',
      'pepper',
      'coriander powder',
      'garam',
      'cardamom',
      'mustard',
      'curry powder',
      'மசாலா',
      'மிளகாய்',
      'மஞ்சள்',
      'சீரகம்',
      'மிளகு',
      'கடுகு',
      'மல்லி',
    ],
  },
  {
    category: 'DAIRY_BEVERAGES',
    keywords: [
      'milk',
      'curd',
      'yogurt',
      'paneer',
      'butter',
      'ghee',
      'cheese',
      'dairy',
      'tea',
      'coffee',
      'buttermilk',
      'aavin',
      'amul',
      'பால்',
      'தயிர்',
      'நெய்',
      'வெண்ணெய்',
      'பன்னீர்',
      'டீ',
      'காபி',
    ],
  },
  {
    category: 'GAS_UTILITIES',
    keywords: [
      'gas',
      'lpg',
      'cylinder',
      'indane',
      'bharatgas',
      'hp gas',
      'water can',
      'utility',
      'electricity',
      'refill',
      'கேஸ்',
      'சிலிண்டர்',
      'தண்ணீர்',
    ],
  },
  {
    category: 'GROCERIES',
    keywords: [
      'supermarket',
      'grocery',
      'groceries',
      'mart',
      'kirana',
      'provision',
      'oil',
      'sugar',
      'salt',
      'soap',
      'dmart',
      'reliance',
      'store',
      'மளிகை',
      'சர்க்கரை',
      'உப்பு',
      'எண்ணெய்',
      'சோப்பு',
    ],
  },
]

/**
 * Validate and compress a receipt image to a <= 400KB JPEG data URL (max 1024px).
 */
export function prepareReceiptImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Please select a receipt image.'))
      return
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      reject(new Error('Please choose a JPEG, PNG, or WebP receipt image.'))
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('Receipt image is too large. Please select one under 15 MB.'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      try {
        const maxDim = 1200
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
        const targetWidth = Math.max(1, Math.round(img.width * scale))
        const targetHeight = Math.max(1, Math.round(img.height * scale))

        const canvas = document.createElement('canvas')
        canvas.width = targetWidth
        canvas.height = targetHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          throw new Error('Browser canvas is unavailable for image compression.')
        }

        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, targetWidth, targetHeight)
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

        // Prefer WebP for crisp receipt text at smaller KB size, fallback to JPEG
        let dataUrl = ''
        const mime = canvas.toDataURL('image/webp', 0.8).startsWith('data:image/webp')
          ? 'image/webp'
          : 'image/jpeg'
        for (const quality of [0.84, 0.76, 0.68, 0.58, 0.48]) {
          dataUrl = canvas.toDataURL(mime, quality)
          if (dataUrl.length <= MAX_RECEIPT_DATA_URL_BYTES) {
            break
          }
        }
        resolve(dataUrl)
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to process receipt image.'))
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Unable to read the selected image file.'))
    }

    img.src = objectUrl
  })
}

/**
 * Create a high-contrast grayscale canvas copy for sharper OCR on stamped seals & faint handwriting.
 */
function preprocessImageForOcr(imageSource) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const maxDim = 1600
        const scale = Math.min(1.5, maxDim / Math.max(img.width || 1, img.height || 1))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(imageSource)
          return
        }

        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)

        const imgData = ctx.getImageData(0, 0, width, height)
        const data = imgData.data
        const contrast = 1.45
        const brightnessOffset = 8

        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
          const adjusted = Math.min(
            255,
            Math.max(0, (lum - 128) * contrast + 128 + brightnessOffset)
          )
          data[i] = adjusted
          data[i + 1] = adjusted
          data[i + 2] = adjusted
        }

        ctx.putImageData(imgData, 0, 0)
        resolve(canvas.toDataURL('image/png'))
      } catch {
        resolve(imageSource)
      }
    }
    img.onerror = () => resolve(imageSource)
    img.src = imageSource
  })
}

function guessCategory(rawText) {
  const normalized = (rawText || '').toLowerCase()
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      return entry.category
    }
  }
  return 'GROCERIES'
}

function hasReadableLetters(text) {
  return /[a-zA-Z\u0B80-\u0BFF]{2,}/.test(text)
}

function countLetters(text) {
  const matches = text.match(/[a-zA-Z\u0B80-\u0BFF]/g)
  return matches ? matches.length : 0
}

function extractVendorName(lines) {
  const skipPattern =
    /(tax\s*invoice|cash\s*bill|bill\s*no|inv\s*no|receipt|invoice|gstin|gst\b|tin\b|date\s*:|time\s*:|tel\s*:|ph\s*:|phone|welcome|thank|description|mrp|qty|oty|amount|தேதி|பில்)/i
  const storePattern =
    /(supermarket|super\s*market|mart|stores?|traders|provision|bakery|hotel|pharmacy|dairy|agencie?s|enterprises|fruits|vegetables|அங்காடி|ஸ்டோர்|மளிகை)/i

  const candidates = []
  for (const line of lines.slice(0, 12)) {
    const cleaned = line
      .replace(/^[^a-zA-Z0-9\u0B80-\u0BFF]+/, '')
      .replace(/[|_~`\\]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned.length < 4 || cleaned.length > 80) continue
    if (/^\d[\d\s./:-]*$/.test(cleaned)) continue
    if (skipPattern.test(cleaned)) continue

    const letters = countLetters(cleaned)
    if (letters < 4) continue
    if (!/[a-zA-Z\u0B80-\u0BFF]{3,}/.test(cleaned)) continue

    candidates.push(cleaned)
  }

  const storeMatch = candidates.find((c) => storePattern.test(c))
  if (storeMatch) return storeMatch

  return candidates[0] || ''
}

function extractBillDate(rawText, fallbackDate) {
  const isoMatch = rawText.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  }
  const dmyMatch = rawText.match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](20\d{2}|\d{2})\b/)
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0')
    const month = dmyMatch[2].padStart(2, '0')
    const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3]
    return `${year}-${month}-${day}`
  }
  return fallbackDate
}

function extractLastCurrencyFromLine(line) {
  const amountPattern = /(?:rs\.?|inr|₹|ரூ\.?)?\s*([\d,]+(?:\.\d{1,2})?)/gi
  const matches = [...line.matchAll(amountPattern)]
  const numbers = matches
    .map((m) => Number.parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 1000000)
  return numbers.length > 0 ? numbers[numbers.length - 1].toFixed(2) : ''
}

function extractTotalAmount(lines, rawText) {
  const ignoreLinePattern =
    /(total\s*qty|\bqty\b|\boty\b|saving|cash\s*tender|cashtender|cash\s*receiver|receiver|change|balance|\bmrp\b|ph\s*:|phone|gstin|\btin\b|bill\s*no)/i
  const explicitTotalPattern =
    /(net\s*amount|net\s*amt|net\s*total|grand\s*total|bill\s*amount|amount\s*payable|payable\s*amount|total\s*amount|total\s*amt|மொத்தம்|நிகர|செலுத்த)/i
  const genericTotalPattern = /(sub\s*total|\btotal\b|ரூ)/i

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]
    if (ignoreLinePattern.test(line)) continue
    if (!explicitTotalPattern.test(line)) continue
    const found = extractLastCurrencyFromLine(line)
    if (found) return found
  }

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]
    if (ignoreLinePattern.test(line)) continue
    if (!genericTotalPattern.test(line)) continue
    const found = extractLastCurrencyFromLine(line)
    if (found) return found
  }

  const filteredText = lines.filter((line) => !ignoreLinePattern.test(line)).join('\n') || rawText
  const decimalMatches = [...filteredText.matchAll(/\b([\d,]{1,8}\.\d{2})\b/g)]
    .map((m) => Number.parseFloat(m[1].replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0 && n < 1000000)
  if (decimalMatches.length > 0) {
    return Math.max(...decimalMatches).toFixed(2)
  }

  return ''
}

function cleanItemName(line) {
  let cleaned = line
    .replace(/^[^a-zA-Z\u0B80-\u0BFF]+/, '')
    .replace(/^(?:[a-zA-Z\u0B80-\u0BFF]{1,2}\s+)+(?=[A-Z\u0B80-\u0BFF]{3,})/, '')
    .replace(/\s+\d+(?:[.,]\d+)?(?:\s+\d+(?:[.,]\d+)?)*\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length < 2 || !hasReadableLetters(cleaned)) return ''
  return cleaned
}

function extractItemsSummary(lines, vendorName) {
  const tableHeaderPattern =
    /(description|item|particulars).*(mrp|qty|oty|rate|amount|amt)|(mrp|qty|oty)\s+(rate|amount)/i
  const stopPattern =
    /^(net\s*amount|net\s*amt|net\s*total|grand\s*total|total\s*qty|no\.?\s*of|today'?s?\s*saving|saving|cashtender|cash\s*tender|cash\s*receiver|sub\s*total|total\b|cgst|sgst|discount|மொத்தம்|நிகர)/i
  const ignorePattern =
    /^(tax\s*invoice|cash\s*bill|receipt|gstin|date|time|tel|ph|phone|thank\s*you|visit\s*again|grand\s*total|net\s*amount|sub\s*total|total|cgst|sgst|discount|cash|upi|card|மொத்தம்|கூடுதல்|நிகர)/i

  const headerIndex = lines.findIndex((line) => tableHeaderPattern.test(line))
  if (headerIndex !== -1) {
    const items = []
    for (let i = headerIndex + 1; i < lines.length; i += 1) {
      const line = lines[i].trim()
      if (!line) continue
      if (stopPattern.test(line)) break
      const itemName = cleanItemName(line)
      if (itemName && itemName !== vendorName) {
        items.push(itemName)
      }
      if (items.length >= 8) break
    }
    if (items.length > 0) {
      return items.join(', ').slice(0, 400)
    }
  }

  const itemLines = []
  for (const line of lines) {
    const cleaned = line.trim()
    if (!cleaned || cleaned === vendorName) continue
    if (cleaned.length < 3) continue
    if (ignorePattern.test(cleaned)) continue
    if (/\d/.test(cleaned) && hasReadableLetters(cleaned)) {
      itemLines.push(cleaned)
    }
    if (itemLines.length >= 6) break
  }
  return itemLines.join(', ').slice(0, 400)
}

/**
 * Parse raw OCR text into structured bill form fields.
 */
export function parseReceiptText(rawText, fallbackDate) {
  const text = (rawText || '').trim()
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const vendorName = extractVendorName(lines)
  const totalAmount = extractTotalAmount(lines, text)
  const billDate = extractBillDate(text, fallbackDate)
  const category = guessCategory(text)
  const itemsSummary = extractItemsSummary(lines, vendorName)

  return {
    vendorName,
    totalAmount,
    billDate,
    category,
    itemsSummary,
    ocrRawText: text,
  }
}

/**
 * Run bilingual Tamil + English (`eng+tam` with `eng` fallback) OCR on a preprocessed receipt image.
 */
export async function scanReceiptWithOcr(imageSource, onProgress, fallbackDate) {
  const tesseractModule = await import('tesseract.js')
  const Tesseract = tesseractModule.default || tesseractModule
  const preprocessed = await preprocessImageForOcr(imageSource)

  const logger = (msg) => {
    if (typeof onProgress === 'function' && msg?.status) {
      const pct = typeof msg.progress === 'number' ? Math.round(msg.progress * 100) : null
      onProgress({ status: msg.status, progress: pct })
    }
  }

  let result
  try {
    result = await Tesseract.recognize(preprocessed, 'eng+tam', { logger })
  } catch {
    result = await Tesseract.recognize(preprocessed, 'eng', { logger })
  }

  const rawText = result?.data?.text || ''
  return parseReceiptText(rawText, fallbackDate)
}
