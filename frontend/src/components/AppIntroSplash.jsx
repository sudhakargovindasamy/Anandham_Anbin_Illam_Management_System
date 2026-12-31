import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnbinIllamLogo } from './FoodIllustrations'
import '../styles/login-porcelain.css'

let launchIntroPlayed = false

export function markLaunchIntroPlayed() {
  launchIntroPlayed = true
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  )
}

function isStandalonePwa() {
  return (
    typeof window !== 'undefined' &&
    Boolean(
      window.matchMedia?.('(display-mode: standalone)').matches ||
        window.navigator.standalone === true
    )
  )
}

export function AppIntroSplash() {
  const { pathname } = useLocation()
  const isLoginRoute = pathname === '/login'
  const [seamless] = useState(() => isStandalonePwa())

  const [phase, setPhase] = useState(() => {
    if (isLoginRoute || launchIntroPlayed || prefersReducedMotion()) {
      return 'done'
    }
    return 'playing'
  })

  useEffect(() => {
    if (isLoginRoute) {
      launchIntroPlayed = true
      setPhase('done')
      return undefined
    }
    if (phase === 'done') return undefined
    launchIntroPlayed = true
    return undefined
  }, [isLoginRoute, phase])

  const skipIntro = useCallback(() => {
    launchIntroPlayed = true
    setPhase('done')
  }, [])

  useEffect(() => {
    if (phase !== 'playing') return undefined

    const fadeTimer = window.setTimeout(() => {
      setPhase('fading')
    }, 1550)

    const doneTimer = window.setTimeout(() => {
      launchIntroPlayed = true
      setPhase('done')
    }, 2300)

    const onKeyDown = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        skipIntro()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [phase, skipIntro])

  if (isLoginRoute || phase === 'done') return null

  return (
    <div
      className={`anbin-splash anbin-launch-splash ${seamless ? 'is-standalone-seamless' : ''} ${phase === 'fading' ? 'is-fading' : ''}`}
      onClick={skipIntro}
      role="presentation"
    >
      <div className="anbin-splash-ring" aria-hidden="true">
        <div className="anbin-launch-emblem">
          <AnbinIllamLogo size={seamless ? 82 : 64} />
        </div>
      </div>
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
  )
}
