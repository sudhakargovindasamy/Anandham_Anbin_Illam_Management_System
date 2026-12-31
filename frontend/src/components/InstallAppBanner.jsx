import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

const DISMISS_KEY = 'anbin_install_banner_dismissed_at'
const INSTALLED_KEY = 'anbin_app_installed'
const DISMISS_DAYS_MS = 7 * 24 * 60 * 60 * 1000

function isStandaloneMode() {
  if (typeof window === 'undefined') return true
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function isMarkedInstalled() {
  if (isStandaloneMode()) return true
  try {
    return window.localStorage.getItem(INSTALLED_KEY) === '1'
  } catch {
    return false
  }
}

function isIosSafari() {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent || ''
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && window.navigator.maxTouchPoints > 1)
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua)
  return isIos && isSafari
}

function isMobileBrowser() {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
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
  const { pathname } = useLocation()
  const isLoginPage = pathname === '/login'

  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [installed, setInstalled] = useState(() => isMarkedInstalled())
  const [dismissedGeneral, setDismissedGeneral] = useState(() => wasRecentlyDismissed())
  const [dismissedOnLogin, setDismissedOnLogin] = useState(false)
  const [loginReady, setLoginReady] = useState(!isLoginPage)
  const [iosSafari] = useState(() => isIosSafari())
  const [mobileBrowser] = useState(() => isMobileBrowser())

  // Reset per-visit login dismissal when entering /login and wait for login intro animation
  useEffect(() => {
    if (!isLoginPage) {
      setLoginReady(true)
      return undefined
    }
    setDismissedOnLogin(false)
    setLoginReady(false)
    const timer = window.setTimeout(() => setLoginReady(true), 2400)
    return () => window.clearTimeout(timer)
  }, [isLoginPage])

  // Check if PWA is already installed (Android Chrome related-apps API)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    if (isStandaloneMode()) {
      setInstalled(true)
      return undefined
    }
    let active = true
    if (typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (!active) return
          if (Array.isArray(apps) && apps.length > 0) {
            try {
              window.localStorage.setItem(INSTALLED_KEY, '1')
            } catch {
              // Ignore storage errors
            }
            setInstalled(true)
          }
        })
        .catch(() => {})
    }
    return () => {
      active = false
    }
  }, [])

  // Always listen for install prompt & install completion (never gate on dismissal so uninstall resets state)
  useEffect(() => {
    if (isStandaloneMode()) {
      setInstalled(true)
      return undefined
    }

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault()
      // If Chrome fires beforeinstallprompt, the app is NOT currently installed — clear stale flag
      try {
        window.localStorage.removeItem(INSTALLED_KEY)
      } catch {
        // Ignore storage errors
      }
      setInstalled(false)
      setDeferredPrompt(event)
    }

    const onAppInstalled = () => {
      try {
        window.localStorage.setItem(INSTALLED_KEY, '1')
      } catch {
        // Ignore storage errors
      }
      setInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [])

  if (installed) return null

  const canShowOnLogin =
    isLoginPage && loginReady && !dismissedOnLogin && (Boolean(deferredPrompt) || mobileBrowser)
  const canShowGeneral =
    !isLoginPage && !dismissedGeneral && (Boolean(deferredPrompt) || iosSafari)

  if (!canShowOnLogin && !canShowGeneral) {
    return null
  }

  const handleDismiss = () => {
    if (isLoginPage) {
      setDismissedOnLogin(true)
      return
    }
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Ignore storage failures
    }
    setDismissedGeneral(true)
  }

  const handleInstall = async () => {
    if (!deferredPrompt) return
    try {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice?.outcome === 'accepted') {
        try {
          window.localStorage.setItem(INSTALLED_KEY, '1')
        } catch {
          // Ignore storage errors
        }
        setInstalled(true)
      }
    } catch {
      // Ignore prompt errors
    } finally {
      setDeferredPrompt(null)
    }
  }

  const subtitleText = deferredPrompt
    ? 'Add to your home screen for quick access & duty alerts.'
    : iosSafari
      ? 'On iPhone: tap Share, then "Add to Home Screen".'
      : 'Tap menu (⋮) in Chrome, then "Install app" or "Add to Home screen".'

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
        <div className="install-app-sub">{subtitleText}</div>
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
