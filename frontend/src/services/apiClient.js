const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '')

const TOKEN_STORAGE_KEY = 'anandham_auth_token'
const USER_STORAGE_KEY = 'anandham_auth_user'
let warmupTriggered = false

export function warmUpBackend() {
  if (warmupTriggered || typeof fetch === 'undefined') return
  warmupTriggered = true
  fetch(`${API_BASE_URL}/actuator/health`, { method: 'GET', mode: 'cors' }).catch(() => {})
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY)
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    localStorage.removeItem(USER_STORAGE_KEY)
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
  } else {
    localStorage.removeItem(USER_STORAGE_KEY)
  }
}

export class ApiError extends Error {
  constructor(message, status, fieldErrors = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

export function formatApiError(err, fallback = 'Something went wrong') {
  if (!err) return fallback
  const base = err.message || fallback
  if (err.fieldErrors && typeof err.fieldErrors === 'object') {
    const details = Object.values(err.fieldErrors).filter(Boolean)
    if (details.length > 0) {
      return `${base}: ${details.join('; ')}`
    }
  }
  return base
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken()
  const headers = new Headers(options.headers || {})
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData

  if (options.body !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const requestBody =
    options.body === undefined
      ? undefined
      : isFormData
        ? options.body
        : JSON.stringify(options.body)

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    body: requestBody,
  })

  if (response.status === 204) {
    return null
  }

  const contentType = response.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await response.json() : null

  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      setStoredToken(null)
      window.dispatchEvent(new Event('anandham:unauthorized'))
    }
    const message = data?.message || data?.error || `Request failed (${response.status})`
    throw new ApiError(message, response.status, data?.fieldErrors || null)
  }

  return data
}
