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

function formatTimeRemaining(expiresAt) {
  if (!expiresAt) return ''
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return 'Expired'
  const hours = Math.ceil(diffMs / 3600000)
  return `${hours}h left`
}

export function StoryStrip() {
  const { user, isAdmin } = useAuth()
  const fileInputRef = useRef(null)

  const [stories, setStories] = useState([])
  const [composerOpen, setComposerOpen] = useState(false)
  const [draftImage, setDraftImage] = useState('')
  const [draftCaption, setDraftCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)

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
  }, [loadStories])

  const handlePickFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setBusy(true)
    try {
      const compressed = await prepareReceiptImage(file)
      setDraftImage(compressed)
      setDraftCaption('')
      setComposerOpen(true)
    } catch (err) {
      setError(formatApiError(err, 'Unable to prepare story image'))
    } finally {
      setBusy(false)
    }
  }

  const handlePublish = async (event) => {
    event.preventDefault()
    if (!draftImage) return
    setBusy(true)
    setError('')
    try {
      await storiesApi.create({
        mediaData: draftImage,
        caption: draftCaption.trim() || null,
      })
      setComposerOpen(false)
      setDraftImage('')
      setDraftCaption('')
      await loadStories()
    } catch (err) {
      setError(formatApiError(err, 'Unable to post story'))
    } finally {
      setBusy(false)
    }
  }

  const activeStory = activeIndex >= 0 ? stories[activeIndex] || null : null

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
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePickFile}
        style={{ display: 'none' }}
        aria-label="Add story photo"
      />
      <div className="story-strip" role="list" aria-label="Hostel stories">
        <button
          type="button"
          className="story-bubble story-add-btn"
          onClick={() => fileInputRef.current?.click()}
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

      {error && (
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}

      <Modal
        open={composerOpen}
        title="Share 24-Hour Story"
        onClose={() => !busy && setComposerOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setComposerOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="story-composer-form" disabled={busy || !draftImage}>
              {busy ? 'Posting...' : 'Post Story'}
            </Button>
          </>
        }
      >
        <form id="story-composer-form" className="stack-md" onSubmit={handlePublish}>
          {draftImage && (
            <div className="story-viewer-media-wrap">
              <img src={draftImage} alt="Story preview" className="story-viewer-img" />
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
          <div className="field-hint">
            Compressed cleanly in KB and visible for 24 hours, then deleted automatically.
          </div>
        </form>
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
              <img src={activeStory.mediaData} alt={activeStory.caption || activeStory.authorName} className="story-viewer-img" />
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
