const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024
const MAX_DATA_URI_LENGTH = 340000

export function validateImageFile(file) {
  if (!file) {
    throw new Error('Please choose an image file first')
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Please select a valid photo (JPG, PNG, or WebP)')
  }
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
    throw new Error('SVG files are not supported. Please choose a JPG, PNG, or WebP photo')
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Selected photo is too large (max 10 MB before optimization)')
  }
}

function loadImageElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Unable to read the selected image file'))
    img.src = objectUrl
  })
}

function encodeCanvasToJpeg(canvas) {
  const qualities = [0.85, 0.72, 0.58]
  for (const quality of qualities) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl && dataUrl.startsWith('data:image/') && dataUrl.length <= MAX_DATA_URI_LENGTH) {
      return dataUrl
    }
  }
  throw new Error('Could not compress image small enough. Please choose another photo')
}

export function renderCroppedAvatar(
  img,
  { viewportSize, zoom = 1, offsetX = 0, offsetY = 0 },
  outputSize = 256,
) {
  const srcW = img?.naturalWidth || img?.width || 0
  const srcH = img?.naturalHeight || img?.height || 0
  if (!srcW || !srcH) {
    throw new Error('Selected image appears empty or corrupted')
  }

  const size = Math.max(1, viewportSize || outputSize)
  const baseScale = Math.max(size / srcW, size / srcH)
  const scale = baseScale * Math.max(1, zoom)
  const dispW = srcW * scale
  const dispH = srcH * scale

  const sSize = Math.min(srcW, srcH, size / scale)
  const rawSx = (dispW / 2 - size / 2 - offsetX) / scale
  const rawSy = (dispH / 2 - size / 2 - offsetY) / scale
  const sx = Math.min(Math.max(0, rawSx), Math.max(0, srcW - sSize))
  const sy = Math.min(Math.max(0, rawSy), Math.max(0, srcH - sSize))

  const canvas = document.createElement('canvas')
  canvas.width = outputSize
  canvas.height = outputSize
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Browser canvas unavailable for image resizing')
  }

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, outputSize, outputSize)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, outputSize, outputSize)

  return encodeCanvasToJpeg(canvas)
}

export async function compressAvatarImage(file, outputSize = 256) {
  validateImageFile(file)

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    return renderCroppedAvatar(img, { viewportSize: outputSize, zoom: 1, offsetX: 0, offsetY: 0 }, outputSize)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
