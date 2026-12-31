import { passkeyApi } from '../services/api'

const LAST_USER_KEY = 'anbin_last_username'
const LOCAL_PASSKEY_KEY = 'anbin_has_passkey'
const LOCAL_PASSKEY_ROW_ID_KEY = 'anbin_local_passkey_row_id'
const BIO_SESSION_KEY = 'anbin_bio_unlocked_session'

export function isWebAuthnSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  )
}

export async function isPlatformBiometricAvailable() {
  if (!isWebAuthnSupported()) return false
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
    }
    return true
  } catch {
    return false
  }
}

export function saveLastUsername(username) {
  try {
    if (username && username.trim()) {
      window.localStorage.setItem(LAST_USER_KEY, username.trim())
    }
  } catch {
    // Ignore storage errors
  }
}

export function getLastUsername() {
  try {
    return window.localStorage.getItem(LAST_USER_KEY) || ''
  } catch {
    return ''
  }
}

export function markLocalPasskey(enabled, rowId = null) {
  try {
    if (enabled) {
      window.localStorage.setItem(LOCAL_PASSKEY_KEY, '1')
      if (rowId != null) {
        window.localStorage.setItem(LOCAL_PASSKEY_ROW_ID_KEY, String(rowId))
      }
    } else {
      window.localStorage.removeItem(LOCAL_PASSKEY_KEY)
      window.localStorage.removeItem(LOCAL_PASSKEY_ROW_ID_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasLocalPasskeyFlag() {
  try {
    return window.localStorage.getItem(LOCAL_PASSKEY_KEY) === '1'
  } catch {
    return false
  }
}

export function clearLocalPasskeyIfMatches(removedRowId, remainingDevices) {
  try {
    if (!Array.isArray(remainingDevices) || remainingDevices.length === 0) {
      markLocalPasskey(false)
      return
    }
    const storedId = window.localStorage.getItem(LOCAL_PASSKEY_ROW_ID_KEY)
    if (storedId && removedRowId != null && String(removedRowId) === storedId) {
      markLocalPasskey(false)
    }
  } catch {
    // Ignore storage errors
  }
}

export function markBiometricSessionUnlocked() {
  try {
    window.sessionStorage.setItem(BIO_SESSION_KEY, '1')
  } catch {
    // Ignore storage errors
  }
}

export function isBiometricSessionUnlocked() {
  try {
    return window.sessionStorage.getItem(BIO_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

export function clearBiometricSessionUnlocked() {
  try {
    window.sessionStorage.removeItem(BIO_SESSION_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function isMobileOrStandalone() {
  if (typeof window === 'undefined') return false
  const standalone = Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
  )
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(window.navigator.userAgent || '')
  return standalone || coarse || mobileUa
}

function b64UrlToBytes(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/')
  const pad = '='.repeat((4 - (padded.length % 4)) % 4)
  const raw = window.atob(padded + pad)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i)
  }
  return bytes
}

function bytesToB64Url(buffer) {
  const bytes = new Uint8Array(buffer)
  let str = ''
  for (let i = 0; i < bytes.length; i += 1) {
    str += String.fromCharCode(bytes[i])
  }
  return window.btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || ''
  if (/iPhone/i.test(ua)) return 'iPhone (Face ID / Touch ID)'
  if (/iPad/i.test(ua)) return 'iPad (Face ID / Touch ID)'
  if (/Android/i.test(ua)) return 'Android Phone (Face / Fingerprint)'
  if (/Windows/i.test(ua)) return 'Windows Hello'
  if (/Mac/i.test(ua)) return 'Mac (Touch ID)'
  return 'Personal Device'
}

export async function registerPasskey() {
  const available = await isPlatformBiometricAvailable()
  if (!available) {
    throw new Error(
      'Face / Fingerprint unlock is not available on this device or browser (requires HTTPS or localhost).'
    )
  }

  const options = await passkeyApi.registerOptions()
  const publicKey = {
    ...options,
    challenge: b64UrlToBytes(options.challenge),
    user: {
      ...options.user,
      id: b64UrlToBytes(options.user.id),
    },
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({
      ...c,
      id: b64UrlToBytes(c.id),
    })),
  }

  const credential = await navigator.credentials.create({ publicKey })
  if (!credential) {
    throw new Error('Biometric registration was cancelled.')
  }

  const result = await passkeyApi.registerVerify({
    clientDataJSON: bytesToB64Url(credential.response.clientDataJSON),
    attestationObject: bytesToB64Url(credential.response.attestationObject),
    deviceLabel: detectDeviceLabel(),
  })
  markLocalPasskey(true, result?.id)
  markBiometricSessionUnlocked()
  return result
}

export async function unlockWithPasskey(usernameHint = '') {
  const available = await isPlatformBiometricAvailable()
  if (!available) {
    throw new Error('Face / Fingerprint unlock is not available on this browser.')
  }

  const effectiveUser = (usernameHint || getLastUsername() || '').trim()
  const options = await passkeyApi.loginOptions(effectiveUser || undefined)
  const publicKey = {
    challenge: b64UrlToBytes(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout || 60000,
    userVerification: options.userVerification || 'required',
    ...(options.allowCredentials?.length
      ? {
          allowCredentials: options.allowCredentials.map((c) => ({
            ...c,
            id: b64UrlToBytes(c.id),
          })),
        }
      : {}),
  }

  const assertion = await navigator.credentials.get({ publicKey })
  if (!assertion) {
    throw new Error('Face / Fingerprint unlock was cancelled.')
  }

  const response = await passkeyApi.loginVerify({
    id: assertion.id,
    clientDataJSON: bytesToB64Url(assertion.response.clientDataJSON),
    authenticatorData: bytesToB64Url(assertion.response.authenticatorData),
    signature: bytesToB64Url(assertion.response.signature),
  })
  if (response?.user?.username) {
    saveLastUsername(response.user.username)
  }
  markLocalPasskey(true)
  markBiometricSessionUnlocked()
  return response
}
