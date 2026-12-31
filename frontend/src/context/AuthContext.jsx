import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import { authApi, notificationsApi } from '../services/api'
import { getStoredToken, getStoredUser, setStoredToken, setStoredUser } from '../services/apiClient'
import {
  clearBiometricSessionUnlocked,
  hasLocalPasskeyFlag,
  isBiometricSessionUnlocked,
  isMobileOrStandalone,
  markBiometricSessionUnlocked,
} from '../utils/webauthn'

export const AuthContext = createContext(null)

function shouldRequireBiometricReunlock() {
  return Boolean(
    getStoredToken() &&
      hasLocalPasskeyFlag() &&
      isMobileOrStandalone() &&
      !isBiometricSessionUnlocked()
  )
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() =>
    getStoredToken() && !shouldRequireBiometricReunlock() ? getStoredUser() : null
  )
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(
    () => Boolean(getStoredToken()) && !shouldRequireBiometricReunlock() && !getStoredUser()
  )

  const refreshUnreadCount = useCallback(async (profile) => {
    const activeUser = profile || user
    if (!activeUser?.memberId) {
      setUnreadCount(0)
      return
    }
    try {
      const data = await notificationsApi.my()
      setUnreadCount(data?.unreadCount || 0)
    } catch {
      // Non-blocking badge refresh
    }
  }, [user])

  const loadSession = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setUnreadCount(0)
      setLoading(false)
      return
    }
    if (shouldRequireBiometricReunlock()) {
      setStoredToken(null)
      setUser(null)
      setUnreadCount(0)
      setLoading(false)
      return
    }
    try {
      const profile = await authApi.me()
      setStoredUser(profile)
      setUser(profile)
      setLoading(false)
      if (profile?.memberId && window.location.pathname !== '/') {
        notificationsApi
          .my()
          .then((notifData) => setUnreadCount(notifData?.unreadCount || 0))
          .catch(() => {})
      } else if (!profile?.memberId) {
        setUnreadCount(0)
      }
    } catch {
      setStoredToken(null)
      setUser(null)
      setUnreadCount(0)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSession()
  }, [loadSession])

  // Keep notification bell badge in sync when new cooking/cleaning alerts arrive
  useEffect(() => {
    if (!user?.memberId) return undefined

    const fetchUnread = () => {
      if (document.visibilityState === 'hidden') return
      notificationsApi
        .my()
        .then((notifData) => setUnreadCount(notifData?.unreadCount || 0))
        .catch(() => {})
    }

    fetchUnread()
    const interval = window.setInterval(fetchUnread, 30000)
    window.addEventListener('focus', fetchUnread)
    document.addEventListener('visibilitychange', fetchUnread)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', fetchUnread)
      document.removeEventListener('visibilitychange', fetchUnread)
    }
  }, [user?.memberId])

  const login = useCallback(async (credentials) => {
    const response = await authApi.login(credentials)
    setStoredToken(response.token)
    setStoredUser(response.user)
    markBiometricSessionUnlocked()
    setUser(response.user)
    if (!response.user?.memberId) {
      setUnreadCount(0)
    }
    return response.user
  }, [])

  const applyLoginResponse = useCallback((response) => {
    setStoredToken(response.token)
    setStoredUser(response.user)
    markBiometricSessionUnlocked()
    setUser(response.user)
    if (!response.user?.memberId) {
      setUnreadCount(0)
    }
    return response.user
  }, [])

  const logout = useCallback(() => {
    clearBiometricSessionUnlocked()
    setStoredToken(null)
    setUser(null)
    setUnreadCount(0)
  }, [])

  useEffect(() => {
    const onUnauthorized = () => {
      logout()
    }
    window.addEventListener('anandham:unauthorized', onUnauthorized)
    return () => window.removeEventListener('anandham:unauthorized', onUnauthorized)
  }, [logout])

  // Auto-logout open tabs right when JWT expires (5-hour session limit)
  useEffect(() => {
    if (!user) return undefined
    const token = getStoredToken()
    if (!token) return undefined

    let expiryMs = 0
    try {
      const part = token.split('.')[1]
      if (!part) return undefined
      const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
      const payload = JSON.parse(window.atob(base64))
      if (typeof payload.exp === 'number') {
        expiryMs = payload.exp * 1000
      }
    } catch {
      return undefined
    }
    if (!expiryMs) return undefined

    const checkExpiry = () => {
      if (Date.now() >= expiryMs) {
        logout()
      }
    }

    const remaining = expiryMs - Date.now()
    if (remaining <= 0) {
      logout()
      return undefined
    }

    const timer = window.setTimeout(checkExpiry, Math.min(remaining + 500, 2_147_483_000))
    window.addEventListener('focus', checkExpiry)
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', checkExpiry)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [user, logout])

  const setUserProfile = useCallback((nextUserOrUpdater) => {
    setUser((prev) => {
      const next = typeof nextUserOrUpdater === 'function' ? nextUserOrUpdater(prev) : nextUserOrUpdater
      setStoredUser(next)
      return next
    })
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      unreadCount,
      setUnreadCount,
      setUserProfile,
      refreshUnreadCount,
      refreshUser: loadSession,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'ADMIN',
      isMember: user?.role === 'MEMBER',
      isFinanceManager: Boolean(user?.financeManager),
      canManageFinance: user?.role === 'ADMIN' || Boolean(user?.financeManager),
      login,
      applyLoginResponse,
      logout,
    }),
    [user, loading, unreadCount, setUserProfile, refreshUnreadCount, loadSession, login, applyLoginResponse, logout]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
