/* global __APP_VERSION__, __APP_BUILT_AT__ */

export const INSTALLED_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? String(__APP_VERSION__) : 'dev'

export const INSTALLED_APP_BUILT_AT =
  typeof __APP_BUILT_AT__ !== 'undefined' ? String(__APP_BUILT_AT__) : ''

export const UPDATE_EVENT_NAME = 'anbin:update-available'

export function formatBuildLabel(isoString = INSTALLED_APP_BUILT_AT) {
  if (!isoString) return 'Local Dev'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Current'
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function notifyUpdateAvailable(info) {
  if (typeof window === 'undefined' || !info?.version) return
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: info }))
}

export async function checkRemoteAppVersion() {
  if (import.meta.env.DEV) {
    return { status: 'dev', hasUpdate: false, remoteVersion: INSTALLED_APP_VERSION, builtAt: INSTALLED_APP_BUILT_AT }
  }
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })
    if (!res.ok) {
      return { status: 'error', hasUpdate: false }
    }
    const data = await res.json()
    const remoteVersion = data?.version ? String(data.version) : ''
    const builtAt = data?.builtAt || null
    const hasUpdate = Boolean(remoteVersion && remoteVersion !== INSTALLED_APP_VERSION)
    if (hasUpdate) {
      notifyUpdateAvailable({ version: remoteVersion, builtAt })
    }
    return { status: 'ok', hasUpdate, remoteVersion, builtAt }
  } catch {
    return { status: 'error', hasUpdate: false }
  }
}

export async function applyAppUpdate(targetVersion) {
  try {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(
        regs.map(async (reg) => {
          // Keep SW registration intact so phone push notification subscriptions are preserved.
          await reg.update().catch(() => {})
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' })
          }
          const pending = reg.installing || reg.waiting
          if (pending) {
            await new Promise((resolve) => {
              const timeout = window.setTimeout(resolve, 1200)
              pending.addEventListener('statechange', () => {
                if (pending.state === 'activated' || pending.state === 'redundant') {
                  window.clearTimeout(timeout)
                  resolve()
                }
              })
            })
          }
        })
      )
    }
  } catch {
    // Proceed straight to hard reload even if cache cleanup fails partially.
  }

  const nextUrl = new URL(window.location.href)
  nextUrl.searchParams.set('v', targetVersion || String(Date.now()))
  window.location.replace(nextUrl.toString())
}
