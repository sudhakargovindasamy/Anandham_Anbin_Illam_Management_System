import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Alert } from './Alert'
import { Button } from './Button'
import { InputField } from './FormFields'
import { Icon } from './Icons'
import { Modal } from './Modal'

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function loadLogoImage() {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = '/icons/icon-192.png?v=3'
  })
}

async function generateBrandedQrPoster(targetUrl) {
  const posterW = 640
  const posterH = 820
  const qrSize = 500

  const qrCanvas = document.createElement('canvas')
  await QRCode.toCanvas(qrCanvas, targetUrl, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#18181b',
      light: '#ffffff',
    },
  })

  const logoImg = await loadLogoImage()

  const canvas = document.createElement('canvas')
  canvas.width = posterW
  canvas.height = posterH
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return qrCanvas.toDataURL('image/png')
  }

  // Clean full-bleed white background (no outer cream frame or nested borders)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, posterW, posterH)

  // Crimson top accent strip
  ctx.fillStyle = '#d62828'
  ctx.fillRect(0, 0, posterW, 12)

  // Top Heading: Anbin Illam
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#18181b'
  ctx.font = '800 50px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif'
  ctx.fillText('Anbin Illam', posterW / 2, 86)

  ctx.fillStyle = '#6b6158'
  ctx.font = '600 22px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif'
  ctx.fillText('Hostel Community Hub', posterW / 2, 130)

  // QR code centered directly on white canvas (no outer box border)
  const qrX = (posterW - qrSize) / 2
  const qrY = 166
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize)

  // Centered logo inside QR (safe with Error Correction Level H)
  if (logoImg) {
    const badgeSize = 108
    const bx = (posterW - badgeSize) / 2
    const by = qrY + (qrSize - badgeSize) / 2
    drawRoundedRect(ctx, bx - 8, by - 8, badgeSize + 16, badgeSize + 16, 18)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.save()
    drawRoundedRect(ctx, bx, by, badgeSize, badgeSize, 14)
    ctx.clip()
    ctx.drawImage(logoImg, bx, by, badgeSize, badgeSize)
    ctx.restore()
  }

  // Bottom greeting: Welcome to our Family
  ctx.fillStyle = '#d62828'
  ctx.font = '800 38px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif'
  ctx.fillText('Welcome to our Family', posterW / 2, 718)

  ctx.fillStyle = '#6b6158'
  ctx.font = '500 20px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif'
  ctx.fillText('Scan to open & Add to Home Screen', posterW / 2, 762)

  return canvas.toDataURL('image/png')
}

export function AppQrModal({ open, onClose }) {
  const [appUrl, setAppUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  )
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    const target = appUrl.trim()
    if (!target) {
      setQrDataUrl('')
      setError('Enter a valid app URL to generate a QR code.')
      return undefined
    }

    setError('')
    generateBrandedQrPoster(target)
      .then((dataUrl) => {
        if (!cancelled) {
          setQrDataUrl(dataUrl)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl('')
          setError('Unable to generate QR code for this URL.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, appUrl])

  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(timer)
  }, [copied])

  const handleCopy = async () => {
    const target = appUrl.trim()
    if (!target) return
    try {
      await navigator.clipboard.writeText(target)
      setCopied(true)
    } catch {
      setError('Unable to copy link automatically. Please copy it from the URL box.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share Anbin Illam App"
      centered
      compact
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="stack-md app-qr-body">
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>

        <div className="app-qr-frame">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Anbin Illam QR code for ${appUrl.trim()}`}
              className="app-qr-image"
            />
          ) : (
            <div className="app-qr-placeholder">QR preview unavailable</div>
          )}
        </div>

        <p className="field-hint" style={{ textAlign: 'center', margin: 0 }}>
          Members can scan this QR on their phone to open Anbin Illam and tap &ldquo;Add to Home Screen&rdquo;.
        </p>

        <InputField
          label="App URL"
          name="appQrUrl"
          value={appUrl}
          onChange={(e) => setAppUrl(e.target.value)}
          placeholder="https://your-hostel-domain.com"
          hint="If testing locally, replace localhost with your LAN IP (e.g., http://192.168.1.10:5173)."
        />

        <div className="row-wrap app-qr-actions" style={{ justifyContent: 'center' }}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleCopy}
            disabled={!appUrl.trim()}
          >
            {copied ? 'Copied Link!' : 'Copy Link'}
          </Button>
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download="anbin-illam-app-qr.png"
              className="btn btn-primary btn-sm"
            >
              <Icon name="download" size={15} />
              <span>Download QR (PNG)</span>
            </a>
          )}
        </div>
      </div>
    </Modal>
  )
}
