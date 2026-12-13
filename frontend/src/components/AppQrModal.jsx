import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Alert } from './Alert'
import { Button } from './Button'
import { InputField } from './FormFields'
import { Icon } from './Icons'
import { Modal } from './Modal'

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
    QRCode.toDataURL(target, {
      width: 240,
      margin: 2,
      color: {
        dark: '#1f1916',
        light: '#ffffff',
      },
    })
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
              alt={`QR code for ${appUrl.trim()}`}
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
