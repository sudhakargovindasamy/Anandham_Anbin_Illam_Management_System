import { passkeyApi } from '../services/api'

const LAST_USER_KEY = 'anbin_last_username'
const LOCAL_PASSKEY_KEY = 'anbin_has_passkey'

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

export function markLocalPasskey(enabled) {
  try {
    if (enabled) {
      window.localStorage.setItem(LOCAL_PASSKEY_KEY, '1')
    } else {
      window.localStorage.removeItem(LOCAL_PASSKEY_KEY)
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
  markLocalPasskey(true)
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
  return response
}
