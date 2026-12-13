import { useEffect, useState } from 'react'

export function MemberAvatar({ name, src, tone = 'neutral', size = 32 }) {
  const [imgFailed, setImgFailed] = useState(false)

  useEffect(() => {
    setImgFailed(false)
  }, [src])

  const words = (name || '?').trim().split(/\s+/)
  const initials = words.length > 1
    ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
    : (words[0]?.slice(0, 2) || '?').toUpperCase()

  const palette =
    tone === 'cooking'
      ? {
          bg: 'var(--color-primary-soft)',
          color: 'var(--color-primary-text)',
          border: 'var(--color-primary-border)',
          shadow: 'var(--clay-shadow-icon-cooking)',
        }
      : tone === 'cleaning'
        ? {
            bg: 'var(--color-accent-teal-soft)',
            color: 'var(--color-accent-teal)',
            border: 'var(--color-accent-teal-border)',
            shadow: 'var(--clay-shadow-icon-cleaning)',
          }
        : {
            bg: 'var(--color-surface-elevated)',
            color: 'var(--color-text-secondary)',
            border: 'var(--color-border)',
            shadow: 'var(--clay-shadow-pill)',
          }

  const showImage = Boolean(src && !imgFailed)

  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: 'var(--radius-full)',
        backgroundColor: palette.bg,
        color: palette.color,
        border: `1.5px solid ${palette.border}`,
        boxShadow: palette.shadow,
        fontSize: size < 30 ? '0.72rem' : size >= 64 ? '1.25rem' : '0.78rem',
        fontWeight: 700,
        flexShrink: 0,
        letterSpacing: '0.02em',
        overflow: 'hidden',
      }}
    >
      {showImage ? (
        <img
          src={src}
          alt=""
          onError={() => setImgFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        initials
      )}
    </span>
  )
}
