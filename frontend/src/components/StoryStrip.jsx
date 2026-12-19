import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from './Alert'
import { MemberAvatar } from './Avatar'
import { Button } from './Button'
import { InputField } from './FormFields'
import { Modal } from './Modal'
import { useAuth } from '../hooks/useAuth'
import { storiesApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { prepareReceiptImage } from '../utils/ocr'

const STORY_FILTERS = [
  { id: 'normal', label: 'Normal', css: 'none' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.28) saturate(1.3) brightness(1.04)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.55) contrast(0.95) brightness(0.96)' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.55) contrast(1.12)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(15deg) saturate(1.15) brightness(1.03)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.15)' },
]

const MAX_VIDEO_DATA_URI_CHARS = 2_150_000
const MAX_RECORD_SECONDS = 10

function formatTimeRemaining(expiresAt) {
  if (!expiresAt) return ''
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return 'Expired'
  const hours = Math.ceil(diffMs / 3600000)
  return `${hours}h left`
}

function bakeFilterIntoImage(dataUrl, filterCss) {
  if (!filterCss || filterCss === 'none') return Promise.resolve(dataUrl)
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.width || 1
        canvas.height = img.height || 1
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.filter = filterCss
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const webp = canvas.toDataURL('image/webp', 0.84)
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.82))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read video data.'))
    reader.readAsDataURL(blob)
  })
}

export function StoryStrip() {
  const { user, isAdmin } = useAuth()
  const galleryInputRef = useRef(null)
  const cameraFallbackRef = useRef(null)
  const videoPreviewRef = useRef(null)
  const streamRef = useRef(null)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const recordTimerRef = useRef(null)

  const [stories, setStories] = useState([])
  const [composerOpen, setComposerOpen] = useState(false)
  const [cameraActive, setCameraActive] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [draftMedia, setDraftMedia] = useState('')
  const [draftType, setDraftType] = useState('image')
  const [selectedFilter, setSelectedFilter] = useState('normal')
  const [draftCaption, setDraftCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)

  const stopCamera = useCallback(() => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // Ignore recorder stop errors
      }
    }
    recorderRef.current = null
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setRecording(false)
    setRecordSeconds(0)
    setCameraActive(false)
  }, [])

  const loadStories = useCallback(async () => {
    try {
      const data = await storiesApi.list()
      setStories(Array.isArray(data) ? data : [])
    } catch {
      // Non-blocking story strip load
    }
  }, [])

  useEffect(() => {
    loadStories()
    return () => stopCamera()
  }, [loadStories, stopCamera])

  const openComposer = () => {
    setError('')
    setDraftMedia('')
    setDraftType('image')
    setSelectedFilter('normal')
    setDraftCaption('')
    setComposerOpen(true)
  }

  const closeComposer = () => {
    if (busy) return
    stopCamera()
    setComposerOpen(false)
    setDraftMedia('')
    setSelectedFilter('normal')
    setDraftCaption('')
  }

  const startLiveCamera = async () => {
    setError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFallbackRef.current?.click()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: true,
      })
      streamRef.current = stream
      setDraftMedia('')
      setCameraActive(true)
      window.requestAnimationFrame(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream
        }
      })
    } catch {
      cameraFallbackRef.current?.click()
    }
  }

  const capturePhotoFromCamera = async () => {
    const video = videoPreviewRef.current
    if (!video || !video.videoWidth) return
    try {
      const canvas = document.createElement('canvas')
      const maxDim = 1200
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight))
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const webp = canvas.toDataURL('image/webp', 0.82)
      const dataUrl = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.8)
      stopCamera()
      setDraftType('image')
      setSelectedFilter('normal')
      setDraftMedia(dataUrl)
    } catch {
      setError('Unable to capture photo from camera.')
    }
  }

  const toggleVideoRecording = () => {
    if (recording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current)
        recordTimerRef.current = null
      }
      setRecording(false)
      return
    }

    const stream = streamRef.current
    if (!stream || typeof MediaRecorder === 'undefined') {
      setError('Live video recording is not supported in this browser. Upload a short video instead.')
      return
    }

    try {
      chunksRef.current = []
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : 'video/mp4'
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 600_000,
      })
      recorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mimeType.startsWith('video/mp4') ? 'video/mp4' : 'video/webm' })
        stopCamera()
        try {
          const dataUrl = await blobToDataUrl(blob)
          if (dataUrl.length > MAX_VIDEO_DATA_URI_CHARS) {
            setError('Recorded video is too large (>1.5 MB). Record a shorter clip (under 10s).')
            return
          }
          setDraftType('video')
          setSelectedFilter('normal')
          setDraftMedia(dataUrl)
        } catch (err) {
          setError(formatApiError(err, 'Unable to read recorded video'))
        }
      }

      recorder.start()
      setRecording(true)
      setRecordSeconds(0)
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1
          if (next >= MAX_RECORD_SECONDS && recorderRef.current?.state === 'recording') {
            recorderRef.current.stop()
          }
          return next
        })
      }, 1000)
    } catch {
      setError('Unable to start live video recording.')
    }
  }

  const handlePickFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setBusy(true)
    stopCamera()

    try {
      if (file.type.startsWith('video/')) {
        if (file.size > 1_550_000) {
          setError('Please choose a short video under 1.5 MB (trimmed clip) to keep storage fast.')
          return
        }
        const dataUrl = await blobToDataUrl(file)
        if (dataUrl.length > MAX_VIDEO_DATA_URI_CHARS) {
          setError('Video file is too large after encoding. Keep videos under 1.5 MB.')
          return
        }
        setDraftType('video')
        setSelectedFilter('normal')
        setDraftMedia(dataUrl)
      } else {
        const compressed = await prepareReceiptImage(file)
        setDraftType('image')
        setSelectedFilter('normal')
        setDraftMedia(compressed)
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to prepare story media'))
    } finally {
      setBusy(false)
    }
  }

  const handlePublish = async (event) => {
    event.preventDefault()
    if (!draftMedia) return
    setBusy(true)
    setError('')
    try {
      const filterObj = STORY_FILTERS.find((f) => f.id === selectedFilter)
      const finalMedia =
        draftType === 'image' ? await bakeFilterIntoImage(draftMedia, filterObj?.css) : draftMedia
      await storiesApi.create({
        mediaData: finalMedia,
        caption: draftCaption.trim() || null,
      })
      closeComposer()
      await loadStories()
    } catch (err) {
      setError(formatApiError(err, 'Unable to post story'))
    } finally {
      setBusy(false)
    }
  }

  const activeStory = activeIndex >= 0 ? stories[activeIndex] || null : null
  const activeIsVideo = activeStory?.mediaData?.startsWith('data:video/')
  const currentFilterCss = STORY_FILTERS.find((f) => f.id === selectedFilter)?.css || 'none'

  const handleDeleteActive = async () => {
    if (!activeStory) return
    setBusy(true)
    try {
      await storiesApi.remove(activeStory.id)
      setActiveIndex(-1)
      await loadStories()
    } catch (err) {
      setError(formatApiError(err, 'Unable to delete story'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="story-strip-wrap">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,video/mp4,video/webm"
        onChange={handlePickFile}
        style={{ display: 'none' }}
        aria-label="Upload story photo or video"
      />
      <input
        ref={cameraFallbackRef}
        type="file"
        accept="image/*,video/mp4,video/webm"
        capture="environment"
        onChange={handlePickFile}
        style={{ display: 'none' }}
        aria-label="Capture story with device camera"
      />
      <div className="story-strip" role="list" aria-label="Hostel stories">
        <button
          type="button"
          className="story-bubble story-add-btn"
          onClick={openComposer}
          disabled={busy}
          role="listitem"
        >
          <span className="story-ring story-ring-add">
            <MemberAvatar
              name={user?.fullName || user?.username}
              src={user?.profilePhoto}
              tone="neutral"
              size={44}
            />
            <span className="story-plus-badge" aria-hidden="true">+</span>
          </span>
          <span className="story-name">Your story</span>
        </button>

        {stories.map((story, idx) => (
          <button
            key={story.id}
            type="button"
            className="story-bubble"
            onClick={() => setActiveIndex(idx)}
            role="listitem"
          >
            <span className="story-ring story-ring-active">
              <MemberAvatar
                name={story.authorName}
                src={story.authorPhoto}
                tone={story.authorRole === 'ADMIN' ? 'cooking' : 'cleaning'}
                size={44}
              />
            </span>
            <span className="story-name">{(story.authorName || 'Member').split(' ')[0]}</span>
          </button>
        ))}
      </div>

      {error && !composerOpen && (
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}

      <Modal
        open={composerOpen}
        title="Share 24-Hour Story"
        onClose={closeComposer}
        footer={
          draftMedia ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setDraftMedia('')
                  setSelectedFilter('normal')
                }}
                disabled={busy}
              >
                Change
              </Button>
              <Button type="submit" form="story-composer-form" disabled={busy}>
                {busy ? 'Posting...' : 'Post Story'}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={closeComposer} disabled={busy}>
              Close
            </Button>
          )
        }
      >
        <div className="stack-md">
          {error && (
            <Alert tone="error" onDismiss={() => setError('')}>
              {error}
            </Alert>
          )}

          {!cameraActive && !draftMedia && (
            <div className="stack-sm">
              <Button type="button" variant="primary" onClick={startLiveCamera} disabled={busy}>
                Open Live Camera (Photo / 10s Video)
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => galleryInputRef.current?.click()}
                disabled={busy}
              >
                Upload Photo or Video (Max 1.5 MB)
              </Button>
              <div className="field-hint">
                Photos compress cleanly in KB with Instagram-style filters. All stories stay visible for 24 hours and auto-delete.
              </div>
            </div>
          )}

          {cameraActive && (
            <div className="stack-sm">
              <div className="story-viewer-media-wrap">
                <video
                  ref={videoPreviewRef}
                  autoPlay
                  muted
                  playsInline
                  className="story-viewer-img"
                />
              </div>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: '0.5rem' }}>
                <Button type="button" variant="secondary" size="sm" onClick={capturePhotoFromCamera} disabled={recording}>
                  Take Photo
                </Button>
                <Button
                  type="button"
                  variant={recording ? 'danger' : 'primary'}
                  size="sm"
                  onClick={toggleVideoRecording}
                >
                  {recording ? `Stop (${recordSeconds}/${MAX_RECORD_SECONDS}s)` : 'Record Video'}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={stopCamera}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {draftMedia && (
            <form id="story-composer-form" className="stack-md" onSubmit={handlePublish}>
              <div className="story-viewer-media-wrap">
                {draftType === 'video' ? (
                  <video src={draftMedia} controls autoPlay playsInline className="story-viewer-img" />
                ) : (
                  <img
                    src={draftMedia}
                    alt="Story preview"
                    className="story-viewer-img"
                    style={{ filter: currentFilterCss }}
                  />
                )}
              </div>

              {draftType === 'image' && (
                <div className="story-filter-strip" role="radiogroup" aria-label="Story effects">
                  {STORY_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`story-filter-pill ${selectedFilter === f.id ? 'active' : ''}`}
                      onClick={() => setSelectedFilter(f.id)}
                      aria-checked={selectedFilter === f.id}
                      role="radio"
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              <InputField
                label="Caption (Optional)"
                name="storyCaption"
                value={draftCaption}
                onChange={(e) => setDraftCaption(e.target.value)}
                placeholder="Share a quick hostel update..."
                maxLength={240}
              />
            </form>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(activeStory)}
        title={activeStory ? `${activeStory.authorName} · ${formatTimeRemaining(activeStory.expiresAt)}` : 'Story'}
        onClose={() => setActiveIndex(-1)}
        footer={
          <>
            {activeStory && (isAdmin || activeStory.userId === user?.userId) && (
              <Button variant="danger" size="sm" onClick={handleDeleteActive} disabled={busy}>
                Delete
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={activeIndex <= 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            >
              Prev
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                activeIndex + 1 < stories.length ? setActiveIndex((i) => i + 1) : setActiveIndex(-1)
              }
            >
              {activeIndex + 1 < stories.length ? 'Next' : 'Done'}
            </Button>
          </>
        }
      >
        {activeStory && (
          <div className="stack-sm">
            <div className="story-viewer-media-wrap">
              {activeIsVideo ? (
                <video
                  src={activeStory.mediaData}
                  controls
                  autoPlay
                  playsInline
                  className="story-viewer-img"
                />
              ) : (
                <img
                  src={activeStory.mediaData}
                  alt={activeStory.caption || activeStory.authorName}
                  className="story-viewer-img"
                />
              )}
            </div>
            {activeStory.caption && (
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', textAlign: 'center' }}>
                {activeStory.caption}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
