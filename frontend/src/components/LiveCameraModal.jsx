import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from './Alert'
import { Button } from './Button'
import { Modal } from './Modal'

export function LiveCameraModal({ open, onClose, onCapture, onFallbackNative }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [capturedUrl, setCapturedUrl] = useState('')
  const [capturedFile, setCapturedFile] = useState(null)
  const [cameraError, setCameraError] = useState('')
  const [starting, setStarting] = useState(false)

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const startCamera = useCallback(async () => {
    stopStream()
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera preview is not supported in this browser.')
      return
    }
    setStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
    } catch {
      setCameraError('Camera access was blocked or unavailable. Use your phone camera or choose a photo.')
    } finally {
      setStarting(false)
    }
  }, [stopStream])

  useEffect(() => {
    if (!open) {
      stopStream()
      if (capturedUrl) URL.revokeObjectURL(capturedUrl)
      setCapturedUrl('')
      setCapturedFile(null)
      setCameraError('')
      return undefined
    }
    startCamera()
    return () => {
      stopStream()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleCapture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    // Capture near-lossless original quality for OCR (compression happens only on DB submit).
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const file = new File([blob], `receipt-camera-${Date.now()}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        })
        if (capturedUrl) URL.revokeObjectURL(capturedUrl)
        setCapturedUrl(URL.createObjectURL(file))
        setCapturedFile(file)
        stopStream()
      },
      'image/jpeg',
      0.95
    )
  }

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl)
    setCapturedUrl('')
    setCapturedFile(null)
    startCamera()
  }

  const handleUsePhoto = () => {
    if (!capturedFile) return
    const file = capturedFile
    stopStream()
    onCapture(file)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        stopStream()
        onClose()
      }}
      title="Take Live Receipt Photo"
      centered
      footer={
        capturedFile ? (
          <>
            <Button type="button" variant="secondary" size="sm" onClick={handleRetake}>
              Retake
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={handleUsePhoto}>
              Use Photo (Full Quality)
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                stopStream()
                onClose()
              }}
            >
              Cancel
            </Button>
            {cameraError && onFallbackNative && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  stopStream()
                  onClose()
                  onFallbackNative()
                }}
              >
                Open Phone Camera
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={starting || Boolean(cameraError)}
              onClick={handleCapture}
            >
              Capture Photo
            </Button>
          </>
        )
      }
    >
      <div className="stack-sm">
        {cameraError && <Alert tone="warning">{cameraError}</Alert>}
        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '3 / 4',
            maxHeight: '62dvh',
            borderRadius: '14px',
            overflow: 'hidden',
            background: '#0a0a0e',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {capturedUrl ? (
            <img
              src={capturedUrl}
              alt="Captured receipt preview"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              {!cameraError && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: '8% 7%',
                    border: '2px dashed rgba(255,255,255,0.68)',
                    borderRadius: '12px',
                    pointerEvents: 'none',
                  }}
                />
              )}
              {starting && (
                <div
                  style={{
                    position: 'absolute',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: 'var(--text-sm)',
                    background: 'rgba(0,0,0,0.55)',
                    padding: '0.45rem 0.9rem',
                    borderRadius: '999px',
                  }}
                >
                  Starting camera...
                </div>
              )}
            </>
          )}
        </div>
        <p className="field-hint" style={{ margin: 0, textAlign: 'center' }}>
          Hold the receipt flat and straight inside the frame. Full-quality photo is used for OCR and
          compressed only when saving.
        </p>
      </div>
    </Modal>
  )
}
