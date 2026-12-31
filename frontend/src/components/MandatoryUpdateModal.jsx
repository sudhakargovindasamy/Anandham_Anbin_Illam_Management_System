import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { Button } from './Button'
import { AnbinIllamLogo } from './FoodIllustrations'
import {
  UPDATE_EVENT_NAME,
  applyAppUpdate,
  checkRemoteAppVersion,
} from '../utils/appUpdate'

const CHECK_INTERVAL_MS = 2 * 60 * 1000

export function MandatoryUpdateModal() {
  const { isAdmin } = useAuth()
  const [updateInfo, setUpdateInfo] = useState(null)
  const [dismissedVersion, setDismissedVersion] = useState('')
  const [updating, setUpdating] = useState(false)

  const checkForUpdate = useCallback(async () => {
    const result = await checkRemoteAppVersion()
    if (result.hasUpdate && result.remoteVersion) {
      setUpdateInfo({ version: result.remoteVersion, builtAt: result.builtAt || null })
    }
  }, [])

  useEffect(() => {
    if (import.meta.env.DEV) return undefined

    checkForUpdate()
    const interval = window.setInterval(checkForUpdate, CHECK_INTERVAL_MS)
    const onFocus = () => checkForUpdate()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate()
      }
    }
    const onUpdateEvent = (event) => {
      const detail = event?.detail
      if (detail?.version) {
        setUpdateInfo({ version: detail.version, builtAt: detail.builtAt || null })
      }
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener(UPDATE_EVENT_NAME, onUpdateEvent)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener(UPDATE_EVENT_NAME, onUpdateEvent)
    }
  }, [checkForUpdate])

  const handleUpdateNow = async () => {
    setUpdating(true)
    await applyAppUpdate(updateInfo?.version)
  }

  const handleLater = () => {
    if (isAdmin || updating) return
    setDismissedVersion(updateInfo?.version || '')
  }

  if (!updateInfo) return null
  if (!isAdmin && dismissedVersion === updateInfo.version) return null

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mandatory-update-title"
      style={{ zIndex: 2000 }}
    >
      <div
        className="modal-panel modal-panel-compact"
        style={{ textAlign: 'center', padding: '1.6rem 1.4rem' }}
      >
        <div className="stack-md" style={{ alignItems: 'center' }}>
          <AnbinIllamLogo size={48} />
          <div className="stack-sm" style={{ gap: '0.35rem' }}>
            <h2
              id="mandatory-update-title"
              style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}
            >
              {isAdmin ? 'Update Required' : 'Update Available'}
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-secondary)',
                lineHeight: 1.5,
              }}
            >
              {isAdmin ? (
                <>
                  A new version of <strong>Anbin Illam</strong> is available. As Admin, please tap{' '}
                  <strong>Update Now</strong> to load the latest version — no need to rescan or
                  reinstall.
                </>
              ) : (
                <>
                  A new version of <strong>Anbin Illam</strong> is available. Tap{' '}
                  <strong>Update Now</strong> to get the latest features, or choose{' '}
                  <strong>Later</strong> to update anytime from Profile.
                </>
              )}
            </p>
          </div>
          <div className="stack-sm" style={{ width: '100%' }}>
            <Button
              type="button"
              variant="primary"
              disabled={updating}
              onClick={handleUpdateNow}
              style={{ width: '100%' }}
            >
              {updating ? 'Updating to Latest...' : 'Update Now'}
            </Button>
            {!isAdmin && (
              <Button
                type="button"
                variant="secondary"
                disabled={updating}
                onClick={handleLater}
                style={{ width: '100%' }}
              >
                Later
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
