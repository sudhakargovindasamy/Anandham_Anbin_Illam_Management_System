import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { AnbinIllamLogo } from '../components/FoodIllustrations'
import { markLaunchIntroPlayed } from '../components/AppIntroSplash'
import { Icon } from '../components/Icons'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../hooks/useAuth'
import { authApi } from '../services/api'
import { formatApiError, warmUpBackend } from '../services/apiClient'
import {
  getLastUsername,
  hasLocalPasskeyFlag,
  isPlatformBiometricAvailable,
  saveLastUsername,
  unlockWithPasskey,
} from '../utils/webauthn'
import '../styles/login-porcelain.css'

const DIAL_DETENTS = [0, 1, 2, 3, 4, 5, 6, 7]
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{7,19}$/

export function LoginPage() {
  const { isAuthenticated, user, login, applyLoginResponse, logout, setUserProfile } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const redirectTo = '/'
  const mustChangePassword = Boolean(isAuthenticated && user?.mustChangePassword)

  const stageRef = useRef(null)
  const slabRef = useRef(null)

  const [mode, setMode] = useState('signin')
  const [username, setUsername] = useState(() => getLastUsername())
  const [password, setPassword] = useState('')
  const [bioReady, setBioReady] = useState(false)
  const [bioBusy, setBioBusy] = useState(false)

  useEffect(() => {
    let active = true
    isPlatformBiometricAvailable().then((ok) => {
      if (active) setBioReady(Boolean(ok))
    })
    return () => {
      active = false
    }
  }, [])

  const [fullName, setFullName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [memberCode, setMemberCode] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showLoginPw, setShowLoginPw] = useState(false)
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)

  useEffect(() => {
    if (mustChangePassword && !currentPassword) {
      setCurrentPassword('Password@123')
    }
  }, [mustChangePassword, currentPassword])

  const [submitting, setSubmitting] = useState(false)
  const [slowSubmit, setSlowSubmit] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  useEffect(() => {
    if (!submitting) {
      setSlowSubmit(false)
      return undefined
    }
    const timer = window.setTimeout(() => setSlowSubmit(true), 3000)
    return () => window.clearTimeout(timer)
  }, [submitting])

  const [isStandalone] = useState(() =>
    typeof window !== 'undefined' &&
    Boolean(
      window.matchMedia?.('(display-mode: standalone)').matches ||
        window.navigator.standalone === true
    )
  )

  const [introPhase, setIntroPhase] = useState(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return 'done'
    }
    return 'playing'
  })

  useEffect(() => {
    markLaunchIntroPlayed()
    warmUpBackend()
  }, [])

  const skipIntro = useCallback(() => {
    setIntroPhase('done')
  }, [])

  useEffect(() => {
    if (introPhase !== 'playing') return undefined

    const fadeTimer = window.setTimeout(() => {
      setIntroPhase('fading')
    }, 1550)

    const doneTimer = window.setTimeout(() => {
      setIntroPhase('done')
    }, 2300)

    const onKeyDown = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        setIntroPhase('done')
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [introPhase])

  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined
    }

    const onPointerMove = (event) => {
      if (event.pointerType !== 'mouse') return
      const stage = stageRef.current
      const slab = slabRef.current
      if (!stage || !slab) return

      const r = slab.getBoundingClientRect()
      const lx = Math.max(-1, Math.min(1, ((event.clientX - r.left) / r.width) * 2 - 1))
      const ly = Math.max(-1, Math.min(1, ((event.clientY - r.top) / r.height) * 2 - 1))

      stage.style.setProperty('--gx', `${(50 + lx * 34).toFixed(1)}%`)
      stage.style.setProperty('--gy', `${(50 + ly * 34).toFixed(1)}%`)
      slab.style.setProperty('--sx', `${(-lx * 14).toFixed(1)}px`)
      slab.style.setProperty('--sy', `${(-ly * 16).toFixed(1)}px`)
      slab.style.setProperty('--hx', `${(lx * 11).toFixed(1)}px`)
      slab.style.setProperty('--hy', `${(ly * 12).toFixed(1)}px`)
    }

    document.addEventListener('pointermove', onPointerMove)
    return () => document.removeEventListener('pointermove', onPointerMove)
  }, [])

  if (isAuthenticated && !user?.mustChangePassword) {
    return <Navigate to={redirectTo} replace />
  }

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setError('')
    setSuccessMsg('')
  }

  const isSignUp = mode === 'signup'

  const userReady = username.trim().length >= 2
  const passwordReady = password.length >= 4

  const nameReady = fullName.trim().length >= 2
  const phoneReady = PHONE_REGEX.test(phoneNumber.trim())
  const idReady = memberCode.trim().length >= 2

  const litDetents = isSignUp
    ? (nameReady ? 3 : 0) + (phoneReady ? 3 : 0) + (idReady ? 2 : 0)
    : (userReady ? 4 : 0) + (passwordReady ? 4 : 0)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSuccessMsg('')

    if (isSignUp) {
      const trimmedName = fullName.trim()
      const trimmedPhone = phoneNumber.trim()
      const trimmedId = memberCode.trim()

      if (trimmedName.length < 2) {
        setError('Please enter your full name.')
        return
      }
      if (!PHONE_REGEX.test(trimmedPhone)) {
        setError('Please enter a valid phone number (8-20 characters).')
        return
      }
      if (!trimmedId) {
        setError('Please enter your member ID.')
        return
      }

      setSubmitting(true)
      try {
        await authApi.signupRequest({
          fullName: trimmedName,
          phoneNumber: trimmedPhone,
          memberCode: trimmedId,
        })
        setFullName('')
        setPhoneNumber('')
        setMemberCode('')
        setSuccessMsg('Request sent to the admin. You can sign in once your account is approved.')
      } catch (err) {
        setError(formatApiError(err, 'Unable to submit registration request'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    const trimmedUsername = username.trim()
    if (!trimmedUsername) {
      setError('Please enter your Member ID.')
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }

    setSubmitting(true)
    try {
      const loggedInUser = await login({ username: trimmedUsername, password })
      saveLastUsername(loggedInUser?.username || trimmedUsername)
      if (loggedInUser?.mustChangePassword) {
        setCurrentPassword(password)
        setNewPassword('')
        setConfirmPassword('')
        setPassword('')
        setError('')
        setSuccessMsg('First-time sign in: please set your new password to continue.')
        return
      }
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(formatApiError(err, 'Invalid username or password'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleFirstLoginPasswordChange = async (event) => {
    event.preventDefault()
    setError('')
    setSuccessMsg('')

    const effectiveCurrent = currentPassword
    if (!effectiveCurrent) {
      setError('Please enter your current password.')
      return
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    if (newPassword === 'Password@123') {
      setError('New password cannot be the default password (Password@123).')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }

    setSubmitting(true)
    try {
      await authApi.changePassword({ currentPassword: effectiveCurrent, newPassword })
      setUserProfile((prev) => (prev ? { ...prev, mustChangePassword: false } : prev))
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(formatApiError(err, 'Unable to change password'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleBiometricUnlock = async () => {
    setError('')
    setSuccessMsg('')
    setBioBusy(true)
    try {
      const response = await unlockWithPasskey(username)
      const loggedInUser = applyLoginResponse(response)
      if (loggedInUser?.mustChangePassword) {
        setCurrentPassword('Password@123')
        setNewPassword('')
        setConfirmPassword('')
        setSuccessMsg('First-time sign in: please set your new password to continue.')
        return
      }
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(formatApiError(err, 'Face / Fingerprint unlock failed. Use password to sign in.'))
    } finally {
      setBioBusy(false)
    }
  }

  return (
    <div className="porcelain-stage" ref={stageRef}>
      <div
        className={`anbin-corner-emblem ${introPhase === 'playing' ? 'is-centered' : ''} ${isStandalone ? 'is-standalone-seamless' : ''}`}
        aria-hidden="true"
      >
        <div className="anbin-corner-emblem-inner">
          <AnbinIllamLogo size={40} />
        </div>
      </div>

      {introPhase !== 'done' && (
        <div
          className={`anbin-splash ${isStandalone ? 'is-standalone-seamless' : ''} ${introPhase === 'fading' ? 'is-fading' : ''}`}
          onClick={skipIntro}
          role="presentation"
        >
          <div className="anbin-splash-ring" aria-hidden="true" />
          <div className="anbin-splash-text">
            <div className="anbin-splash-title">ANBIN ILLAM</div>
            <div className="anbin-splash-sub">Shared Kitchen · Warm Hostel Home</div>
          </div>
          <button
            type="button"
            className="anbin-splash-skip"
            onClick={(event) => {
              event.stopPropagation()
              skipIntro()
            }}
          >
            Skip
          </button>
        </div>
      )}

      <section
        className={`porcelain-slab ${introPhase === 'playing' ? 'is-intro-hidden' : 'is-intro-revealed'}`}
        ref={slabRef}
        aria-label="Authentication"
      >
        <div className="porcelain-slab-top">
          <div className="porcelain-wordmark">
            <span className="porcelain-pip" aria-hidden="true" />
            <span>ANBIN ILLAM</span>
          </div>

          <div className="porcelain-top-controls">
            {!mustChangePassword && (
              <div
                className="porcelain-groove"
                data-mode={mode}
                role="group"
                aria-label="Authentication mode"
              >
                <span className="porcelain-groove-thumb" aria-hidden="true" />
                <button
                  type="button"
                  aria-pressed={!isSignUp}
                  onClick={() => switchMode('signin')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  aria-pressed={isSignUp}
                  onClick={() => switchMode('signup')}
                >
                  Sign Up
                </button>
              </div>
            )}

            <button
              type="button"
              className="porcelain-theme-btn"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Night Mode'}
              title={isDark ? 'Light Mode' : 'Night Mode'}
            >
              <Icon name={isDark ? 'sun' : 'moon'} size={15} />
            </button>
          </div>
        </div>

        <div className="porcelain-dial-wrap">
          <div className="porcelain-dial" aria-hidden="true">
            <div
              className="porcelain-detents"
              style={{ transform: `rotate(${litDetents * 11}deg)` }}
            >
              {DIAL_DETENTS.map((index) => (
                <span
                  key={index}
                  className={`porcelain-detent ${index < litDetents ? 'is-on' : ''}`}
                  style={{ '--i': index }}
                />
              ))}
            </div>
            <div className={`porcelain-dial-cap ${litDetents === 8 ? 'is-ready' : ''}`}>
              <AnbinIllamLogo size={20} />
            </div>
          </div>
          <div className={`porcelain-dial-caption ${litDetents === 8 ? 'is-ready' : ''}`}>
            {litDetents === 8
              ? isSignUp
                ? 'Anbin Illam · Ready to request'
                : 'Anbin Illam · Ready to sign in'
              : 'Anbin Illam · Hostel Community Hub'}
          </div>
        </div>

        <h1 className="porcelain-heading">
          {mustChangePassword
            ? 'Set new password.'
            : isSignUp
              ? 'Request access.'
              : 'Welcome back.'}
        </h1>
        <p className="porcelain-sub">
          {mustChangePassword
            ? 'First-time sign in: change your default password before entering Anbin Illam.'
            : isSignUp
              ? 'Enter your name, phone number, and ID to notify the admin.'
              : 'Enter your Member ID and password to sign in.'}
        </p>

        {mustChangePassword ? (
          <form onSubmit={handleFirstLoginPasswordChange} noValidate>
            <div key="first-login-password" className="porcelain-fields-panel">
              <label className="porcelain-label" htmlFor="first-current-password">
                Current Password (Locked)
              </label>
              <div className="porcelain-well porcelain-well-password">
                <input
                  id="first-current-password"
                  name="currentPassword"
                  type={showCurrentPw ? 'text' : 'password'}
                  value={currentPassword}
                  readOnly
                  aria-readonly="true"
                  autoComplete="current-password"
                  aria-describedby="login-status-msg"
                  required
                />
                <button
                  type="button"
                  className="porcelain-eye-btn"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                  title={showCurrentPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showCurrentPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>

              <label className="porcelain-label" htmlFor="first-new-password">
                New Password
              </label>
              <div className="porcelain-well porcelain-well-password">
                <input
                  id="first-new-password"
                  name="newPassword"
                  type={showNewPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  minLength={8}
                  aria-describedby="login-status-msg"
                  required
                />
                <button
                  type="button"
                  className="porcelain-eye-btn"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  title={showNewPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showNewPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>

              <label className="porcelain-label" htmlFor="first-confirm-password">
                Confirm New Password
              </label>
              <div className="porcelain-well porcelain-well-password">
                <input
                  id="first-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  minLength={8}
                  aria-describedby="login-status-msg"
                  required
                />
                <button
                  type="button"
                  className="porcelain-eye-btn"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                  title={showConfirmPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showConfirmPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
            </div>

            <p
              id="login-status-msg"
              className={`porcelain-msg ${error ? 'is-err' : ''}`}
              role={error ? 'alert' : 'status'}
              aria-live="polite"
            >
              {error || successMsg}
            </p>

            <button type="submit" className="porcelain-submit" disabled={submitting}>
              {submitting ? 'Updating Password...' : 'Update Password & Continue'}
            </button>

            <p className="porcelain-foot" style={{ marginTop: '0.85rem' }}>
              Signed in as <strong>{user?.fullName || user?.username}</strong>.{' '}
              <button
                type="button"
                onClick={() => {
                  setCurrentPassword('')
                  setNewPassword('')
                  setConfirmPassword('')
                  setError('')
                  setSuccessMsg('')
                  logout()
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: 'inherit',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                Sign out
              </button>
            </p>
          </form>
        ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div key={mode} className="porcelain-fields-panel">
          {isSignUp ? (
            <>
              <label className="porcelain-label" htmlFor="signup-fullname">
                Full Name
              </label>
              <div className="porcelain-well">
                <input
                  id="signup-fullname"
                  name="fullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  autoComplete="name"
                  placeholder="Enter your full name"
                  maxLength={120}
                  aria-describedby="login-status-msg"
                  required
                />
              </div>

              <label className="porcelain-label" htmlFor="signup-phone">
                Phone Number
              </label>
              <div className="porcelain-well">
                <input
                  id="signup-phone"
                  name="phoneNumber"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  autoComplete="tel"
                  placeholder="e.g., 9876543210"
                  maxLength={20}
                  aria-describedby="login-status-msg"
                  required
                />
              </div>

              <label className="porcelain-label" htmlFor="signup-member-id">
                Member ID
              </label>
              <div className="porcelain-well">
                <input
                  id="signup-member-id"
                  name="memberCode"
                  type="text"
                  value={memberCode}
                  onChange={(e) => setMemberCode(e.target.value)}
                  placeholder="e.g., ANF-012"
                  maxLength={30}
                  aria-describedby="login-status-msg"
                  required
                />
              </div>
            </>
          ) : (
            <>
              <label className="porcelain-label" htmlFor="login-username">
                Member ID
              </label>
              <div className="porcelain-well">
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  placeholder="Enter your Member ID (or admin username)"
                  aria-describedby="login-status-msg"
                  required
                />
              </div>

              <label className="porcelain-label" htmlFor="login-password">
                Password
              </label>
              <div className="porcelain-well porcelain-well-password">
                <input
                  id="login-password"
                  name="password"
                  type={showLoginPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  aria-describedby="login-status-msg"
                  required
                />
                <button
                  type="button"
                  className="porcelain-eye-btn"
                  onClick={() => setShowLoginPw((v) => !v)}
                  aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                  title={showLoginPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showLoginPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
            </>
          )}
          </div>

          <p
            id="login-status-msg"
            className={`porcelain-msg ${error ? 'is-err' : ''}`}
            role={error ? 'alert' : 'status'}
            aria-live="polite"
          >
            {error ||
              successMsg ||
              (submitting && slowSubmit
                ? 'Waking up server, please wait...'
                : litDetents === 8
                  ? isSignUp
                    ? 'Ready to send request to admin.'
                    : 'Credentials ready to unlock.'
                  : '')}
          </p>

          <button type="submit" className="porcelain-submit" disabled={submitting || bioBusy}>
            {submitting
              ? isSignUp
                ? 'Sending Request...'
                : 'Signing in...'
              : isSignUp
                ? 'Request'
                : 'Sign In'}
          </button>

          {!isSignUp && bioReady && (hasLocalPasskeyFlag() || Boolean(getLastUsername())) && (
            <button
              type="button"
              disabled={submitting || bioBusy}
              onClick={handleBiometricUnlock}
              style={{
                marginTop: '0.65rem',
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.72rem 1rem',
                borderRadius: '14px',
                border: '1px solid var(--porcelain-slab-border)',
                background: 'var(--porcelain-cap-bg)',
                color: 'var(--porcelain-ink)',
                fontWeight: 700,
                fontSize: '0.92rem',
                cursor: 'pointer',
              }}
            >
              <Icon name="fingerprint" size={18} />
              <span>{bioBusy ? 'Verifying Biometrics...' : 'Unlock with Face / Fingerprint'}</span>
            </button>
          )}
        </form>
        )}

        {!mustChangePassword && (
          <p className="porcelain-foot">
            {isSignUp
              ? 'Not registered yet? Your request goes directly to the hostel admin.'
              : 'Anbin Illam · Hostel cooking, cleaning, and daily night meal tracker'}
          </p>
        )}
      </section>
    </div>
  )
}
