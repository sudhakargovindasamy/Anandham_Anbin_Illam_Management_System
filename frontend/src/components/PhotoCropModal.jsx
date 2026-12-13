import { useEffect, useRef, useState } from 'react'
import { Alert } from './Alert'
import { Button } from './Button'
import { Modal } from './Modal'
import { renderCroppedAvatar } from '../utils/image'

const MIN_ZOOM = 1
const MAX_ZOOM = 3
const DEFAULT_VIEWPORT_SIZE = 260

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function getBounds(imgMeta, viewportSize, zoom) {
  if (!imgMeta.width || !imgMeta.height || !viewportSize) {
    return { dispW: viewportSize, dispH: viewportSize, maxOffsetX: 0, maxOffsetY: 0 }
  }
  const baseScale = Math.max(viewportSize / imgMeta.width, viewportSize / imgMeta.height)
  const scale = baseScale * zoom
  const dispW = imgMeta.width * scale
  const dispH = imgMeta.height * scale
  return {
    dispW,
    dispH,
    maxOffsetX: Math.max(0, (dispW - viewportSize) / 2),
    maxOffsetY: Math.max(0, (dispH - viewportSize) / 2),
  }
}

export function PhotoCropModal({ open, file, busy = false, error = '', onClose, onApply }) {
  const viewportRef = useRef(null)
  const imgRef = useRef(null)
  const dragRef = useRef(null)

  const [objectUrl, setObjectUrl] = useState('')
  const [imgMeta, setImgMeta] = useState({ width: 0, height: 0 })
  const [viewportSize, setViewportSize] = useState(DEFAULT_VIEWPORT_SIZE)
  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (!open || !file) {
      setObjectUrl('')
      setImgMeta({ width: 0, height: 0 })
      setZoom(MIN_ZOOM)
      setOffset({ x: 0, y: 0 })
      setLocalError('')
      return undefined
    }

    const url = URL.createObjectURL(file)
    setObjectUrl(url)
    setImgMeta({ width: 0, height: 0 })
    setZoom(MIN_ZOOM)
    setOffset({ x: 0, y: 0 })
    setLocalError('')

    return () => {
      URL.revokeObjectURL(url)
    }
  }, [open, file])

  useEffect(() => {
    if (!open) return undefined
    const node = viewportRef.current
    if (!node) return undefined

    const updateSize = () => {
      if (node.clientWidth > 0) {
        setViewportSize(node.clientWidth)
      }
    }
    updateSize()

    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(updateSize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [open])

  const { dispW, dispH, maxOffsetX, maxOffsetY } = getBounds(imgMeta, viewportSize, zoom)
  const imageReady = imgMeta.width > 0 && imgMeta.height > 0

  const handleImageLoad = (event) => {
    const el = event.currentTarget
    setImgMeta({
      width: el.naturalWidth || el.width,
      height: el.naturalHeight || el.height,
    })
    setLocalError('')
  }

  const handleImageError = () => {
    setLocalError('Unable to read the selected image file')
  }

  const handleZoomChange = (nextZoomValue) => {
    const nextZoom = clamp(nextZoomValue, MIN_ZOOM, MAX_ZOOM)
    const nextBounds = getBounds(imgMeta, viewportSize, nextZoom)
    setZoom(nextZoom)
    setOffset((prev) => ({
      x: clamp(prev.x, -nextBounds.maxOffsetX, nextBounds.maxOffsetX),
      y: clamp(prev.y, -nextBounds.maxOffsetY, nextBounds.maxOffsetY),
    }))
  }

  const handlePointerDown = (event) => {
    if (!imageReady || busy) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    }
    setIsDragging(true)
  }

  const handlePointerMove = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    setOffset({
      x: clamp(drag.originX + dx, -maxOffsetX, maxOffsetX),
      y: clamp(drag.originY + dy, -maxOffsetY, maxOffsetY),
    })
  }

  const endDrag = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setIsDragging(false)
  }

  const handleReset = () => {
    setZoom(MIN_ZOOM)
    setOffset({ x: 0, y: 0 })
  }

  const handleApply = () => {
    if (!imgRef.current || !imageReady || busy) return
    try {
      setLocalError('')
      const dataUrl = renderCroppedAvatar(
        imgRef.current,
        {
          viewportSize,
          zoom,
          offsetX: offset.x,
          offsetY: offset.y,
        },
        256,
      )
      onApply(dataUrl)
    } catch (err) {
      setLocalError(err?.message || 'Unable to crop the selected image')
    }
  }

  const displayError = localError || error

  return (
    <Modal
      open={open}
      title="Crop Profile Photo"
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busy || !imageReady}
            onClick={handleApply}
          >
            {busy ? 'Saving...' : 'Apply & Save'}
          </Button>
        </>
      }
    >
      <div className="photo-crop-stack">
        {displayError && <Alert tone="error">{displayError}</Alert>}

        <div
          ref={viewportRef}
          className={`photo-crop-viewport ${isDragging ? 'is-dragging' : ''}`.trim()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="application"
          aria-label="Drag to position your profile photo"
        >
          {objectUrl && (
            <img
              ref={imgRef}
              src={objectUrl}
              alt="Crop preview"
              draggable={false}
              onLoad={handleImageLoad}
              onError={handleImageError}
              className="photo-crop-image"
              style={{
                width: `${dispW}px`,
                height: `${dispH}px`,
                transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`,
              }}
            />
          )}
          <div className="photo-crop-mask" aria-hidden="true">
            <div className="photo-crop-circle" />
          </div>
        </div>

        <div className="photo-crop-controls">
          <div className="photo-crop-zoom-row">
            <label htmlFor="photo-crop-zoom" className="photo-crop-zoom-label">
              Zoom <span className="mono">{zoom.toFixed(1)}x</span>
            </label>
            <input
              id="photo-crop-zoom"
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step="0.05"
              value={zoom}
              disabled={!imageReady || busy}
              onChange={(event) => handleZoomChange(Number(event.target.value))}
              className="photo-crop-slider"
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || (!offset.x && !offset.y && zoom === MIN_ZOOM)}
              onClick={handleReset}
            >
              Reset
            </Button>
          </div>
          <p className="photo-crop-hint">
            Drag to reposition · Slide to zoom · Saved at 256×256
          </p>
        </div>
      </div>
    </Modal>
  )
}
