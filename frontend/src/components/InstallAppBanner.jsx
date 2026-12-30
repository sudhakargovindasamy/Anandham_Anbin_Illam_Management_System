import { useEffect, useState } from 'react'

const DISMISS_KEY = 'anbin_install_banner_dismissed_at'
const DISMISS_DAYS_MS = 7 * 24 * 60 * 60 * 1000

function isStandaloneMode() {
  if (typeof window === 'undefined') return true
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function isIosSafari() {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent || ''
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1)
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua)
  return isIos && isSafari
}

function wasRecentlyDismissed() {
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY)
    if (!raw) return false
    return Date.now() - Number(raw) < DISMISS_DAYS_MS
  } catch {
    return false
  }
}

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [showIosGuide, setShowIosGuide] = useState(false)
  const [dismissed, setDismissed] = useState(() => wasRecentlyDismissed())
  const [installed, setInstalled] = useState(() => isStandaloneMode())

  useEffect(() => {
    if (installed || dismissed) return undefined

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault()
      setDeferredPrompt(event)
    }

    const onAppInstalled = () => {
      setInstalled(true)
      setDeferredPrompt(null)
      setShowIosGuide(false)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)

    if (isIosSafari()) {
      setShowIosGuide(true)
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [installed, dismissed])

  if (installed || dismissed || (!deferredPrompt && !showIosGuide)) {
    return null
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Ignore storage failures
    }
    setDismissed(true)
    setDeferredPrompt(null)
    setShowIosGuide(false)
  }

  const handleInstall = async () => {
    if (!deferredPrompt) return
    try {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice?.outcome === 'accepted') {
        setInstalled(true)
      }
    } catch {
      // Ignore prompt errors
    } finally {
      setDeferredPrompt(null)
    }
  }

  return (
    <aside className="install-app-banner no-print" role="region" aria-label="Install Anbin Illam App">
      <img
        src="/icons/icon-192.png?v=3"
        alt="Anbin Illam"
        className="install-app-icon"
        width={42}
        height={42}
      />
      <div className="install-app-text">
        <div className="install-app-title">Install Anbin Illam App</div>
        <div className="install-app-sub">
          {deferredPrompt
            ? 'Add to your home screen for quick access & duty alerts.'
            : 'On iPhone: tap Share, then "Add to Home Screen".'}
        </div>
      </div>
      <div className="install-app-actions">
        {deferredPrompt && (
          <button type="button" className="btn btn-primary btn-sm" onClick={handleInstall}>
            Install
          </button>
        )}
        <button
          type="button"
          className="install-app-close"
          onClick={handleDismiss}
          aria-label="Dismiss install banner"
          title="Dismiss"
        >
          ×
        </button>
      </div>
    </aside>
  )
}
