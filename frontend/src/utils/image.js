const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024
const MAX_DATA_URI_LENGTH = 340000

function loadImageElement(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Unable to read the selected image file'))
    img.src = objectUrl
  })
}

export async function compressAvatarImage(file, outputSize = 256) {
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

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    const srcW = img.naturalWidth || img.width
    const srcH = img.naturalHeight || img.height
    if (!srcW || !srcH) {
      throw new Error('Selected image appears empty or corrupted')
    }

    const side = Math.min(srcW, srcH)
    const sx = Math.floor((srcW - side) / 2)
    const sy = Math.floor((srcH - side) / 2)

    const canvas = document.createElement('canvas')
    canvas.width = outputSize
    canvas.height = outputSize
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Browser canvas unavailable for image resizing')
    }

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, sx, sy, side, side, 0, 0, outputSize, outputSize)

    const qualities = [0.85, 0.72, 0.58]
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= MAX_DATA_URI_LENGTH) {
        return dataUrl
      }
    }

    throw new Error('Could not compress image small enough. Please choose another photo')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
