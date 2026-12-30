import { useCallback, useEffect, useState } from 'react'
import { AnbinIllamLogo } from './FoodIllustrations'
import { Button } from './Button'

/* global __APP_VERSION__ */
const CURRENT_VERSION = typeof __APP_VERSION__ !== 'undefined' ? String(__APP_VERSION__) : 'dev'
const CHECK_INTERVAL_MS = 5 * 60 * 1000

export function MandatoryUpdateModal() {
  const [updateInfo, setUpdateInfo] = useState(null)
  const [updating, setUpdating] = useState(false)

  const checkForUpdate = useCallback(async () => {
    if (import.meta.env.DEV) return
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      })
      if (!res.ok) return
      const data = await res.json()
      const remoteVersion = data?.version ? String(data.version) : ''
      if (remoteVersion && remoteVersion !== CURRENT_VERSION) {
        setUpdateInfo({ version: remoteVersion, builtAt: data?.builtAt || null })
      }
    } catch {
      // Ignore offline/transient check errors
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

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [checkForUpdate])

  const handleUpdateNow = async () => {
    setUpdating(true)
    try {
      if ('caches' in window) {
        const keys = await caches.keys()
        await Promise.all(keys.map((key) => caches.delete(key)))
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(
          regs.map(async (reg) => {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' })
            }
            await reg.update().catch(() => {})
          })
        )
      }
    } catch {
      // Proceed straight to hard reload even if cache cleanup fails partially
    }

    const nextUrl = new URL(window.location.href)
    nextUrl.searchParams.set('v', updateInfo?.version || String(Date.now()))
    window.location.replace(nextUrl.toString())
  }

  if (!updateInfo) return null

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
              Update Required
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-secondary)',
                lineHeight: 1.5,
              }}
            >
              A new version of <strong>Anbin Illam</strong> is available with the latest features
              and fixes. Please update now to continue using the app.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            disabled={updating}
            onClick={handleUpdateNow}
            style={{ width: '100%' }}
          >
            {updating ? 'Updating to Latest...' : 'Update Now'}
          </Button>
        </div>
      </div>
    </div>
  )
}
