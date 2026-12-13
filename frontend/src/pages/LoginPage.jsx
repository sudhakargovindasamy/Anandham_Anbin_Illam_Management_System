import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { BrandClocheMark } from '../components/FoodIllustrations'
import { Icon } from '../components/Icons'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../hooks/useAuth'
import { formatApiError } from '../services/apiClient'
import '../styles/login-porcelain.css'

const DIAL_DETENTS = [0, 1, 2, 3, 4, 5, 6, 7]

export function LoginPage() {
  const { isAuthenticated, login } = useAuth()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = location.state?.from?.pathname || '/'

  const stageRef = useRef(null)
  const slabRef = useRef(null)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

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

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  const userReady = username.trim().length >= 2
  const passwordReady = password.length >= 4
  const litDetents = (userReady ? 4 : 0) + (passwordReady ? 4 : 0)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    const trimmedUsername = username.trim()
    if (!trimmedUsername) {
      setError('Please enter your username.')
      return
    }
    if (!password) {
      setError('Please enter your password.')
      return
    }

    setSubmitting(true)
    try {
      await login({ username: trimmedUsername, password })
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(formatApiError(err, 'Invalid username or password'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="porcelain-stage" ref={stageRef}>
      <section className="porcelain-slab" ref={slabRef} aria-label="Sign in">
        <div className="porcelain-slab-top">
          <div className="porcelain-wordmark">
            <span className="porcelain-pip" aria-hidden="true" />
            <span>ANANDHAM</span>
          </div>

          <div
            className="porcelain-groove"
            data-theme-mode={theme}
            role="group"
            aria-label="Theme mode"
          >
            <span className="porcelain-groove-thumb" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
            >
              <Icon name="sun" size={12} />
              <span>Light</span>
            </button>
            <button
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
            >
              <Icon name="moon" size={12} />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="porcelain-dial-wrap" aria-hidden="true">
          <div className="porcelain-dial">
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
              <BrandClocheMark size={17} />
            </div>
          </div>
        </div>

        <h1 className="porcelain-heading">Welcome back.</h1>
        <p className="porcelain-sub">
          Sign in to Anandham Night Food Monitor.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label className="porcelain-label" htmlFor="login-username">
            Username
          </label>
          <div className="porcelain-well">
            <input
              id="login-username"
              name="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="Enter your username"
              aria-describedby="login-status-msg"
              required
            />
          </div>

          <label className="porcelain-label" htmlFor="login-password">
            Password
          </label>
          <div className="porcelain-well">
            <input
              id="login-password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Enter your password"
              aria-describedby="login-status-msg"
              required
            />
          </div>

          <p
            id="login-status-msg"
            className={`porcelain-msg ${error ? 'is-err' : ''}`}
            role={error ? 'alert' : 'status'}
            aria-live="polite"
          >
            {error || (litDetents === 8 ? 'Credentials ready to unlock.' : '')}
          </p>

          <button type="submit" className="porcelain-submit" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="porcelain-foot">Hostel cooking, cleaning, and daily night meal tracker</p>
      </section>
    </div>
  )
}
