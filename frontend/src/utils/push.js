import { pushApi } from '../services/api'

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function arrayBufferToBase64(buffer) {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return window.btoa(binary)
}

export async function getActivePushSubscription() {
  if (!isPushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return null
  return reg.pushManager.getSubscription()
}

export async function subscribeToPhonePush() {
  if (!isPushSupported()) {
    throw new Error('This browser does not support Web Push notifications.')
  }
  if (!window.isSecureContext && window.location.hostname !== 'localhost') {
    throw new Error('Phone push notifications require HTTPS. Open the app over HTTPS.')
  }

  const keyInfo = await pushApi.publicKey()
  if (!keyInfo?.configured || !keyInfo?.publicKey) {
    throw new Error('Push notifications are not configured on the server yet.')
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notification permission is blocked in browser settings. Please allow notifications and try again.'
        : 'Notification permission was dismissed.'
    )
  }

  const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
  await navigator.serviceWorker.ready

  const applicationServerKey = urlBase64ToUint8Array(keyInfo.publicKey)

  const submitSubscription = async (targetSub) => {
    const p256dh = arrayBufferToBase64(targetSub.getKey('p256dh'))
    const auth = arrayBufferToBase64(targetSub.getKey('auth'))
    if (!p256dh || !auth) {
      throw new Error('Browser did not return valid push encryption keys.')
    }
    return pushApi.subscribe({
      endpoint: targetSub.endpoint,
      p256dh,
      auth,
      userAgent: navigator.userAgent || '',
    })
  }

  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    })
  }

  try {
    return await submitSubscription(sub)
  } catch (err) {
    // Same phone switched accounts: rotate browser push endpoint safely
    // (never overwrites or deletes the other user's subscription on the server).
    if (err?.status === 403) {
      await sub.unsubscribe().catch(() => {})
      const freshSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      })
      try {
        return await submitSubscription(freshSub)
      } catch (retryErr) {
        if (retryErr?.status === 403) {
          throw new Error(
            'This browser is still linked to another account’s alerts. Clear site data or disable Phone Alerts in that other account first.'
          )
        }
        throw retryErr
      }
    }
    throw err
  }
}

export async function unsubscribeFromPhonePush() {
  const sub = await getActivePushSubscription()
  if (!sub) {
    return { removed: false }
  }
  const endpoint = sub.endpoint
  await sub.unsubscribe().catch(() => {})
  return pushApi.unsubscribe(endpoint)
}
