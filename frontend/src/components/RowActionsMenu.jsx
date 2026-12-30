import { Fragment, useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'

export function RowActionsMenu({ items = [], label = 'More actions' }) {
  const visibleItems = items.filter(Boolean)
  const [openStyle, setOpenStyle] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!openStyle) return undefined
    const onPointerDown = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target)
      ) {
        setOpenStyle(null)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpenStyle(null)
    }
    const onClose = () => setOpenStyle(null)
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [openStyle])

  if (visibleItems.length === 0) return null

  const toggleMenu = (event) => {
    event.stopPropagation()
    if (openStyle) {
      setOpenStyle(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const menuWidth = 200
    const estimatedHeight = visibleItems.length * 42 + 16
    const openUp = window.innerHeight - rect.bottom < estimatedHeight + 12
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12))
    setOpenStyle({
      position: 'fixed',
      left,
      width: menuWidth,
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    })
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`member-menu-trigger ${openStyle ? 'active' : ''}`}
        aria-label={label}
        aria-expanded={Boolean(openStyle)}
        onClick={toggleMenu}
      >
        <Icon name="more" size={16} />
      </button>

      {openStyle && (
        <div
          ref={menuRef}
          className="phone-more-menu member-row-menu"
          style={openStyle}
          role="menu"
        >
          {visibleItems.map((item, idx) => (
            <Fragment key={item.key || item.label || idx}>
              {item.dividerBefore && <div className="phone-more-divider" />}
              <button
                type="button"
                className={`phone-more-item member-menu-item ${
                  item.tone === 'danger' ? 'danger' : item.tone === 'success' ? 'success' : ''
                }`}
                role="menuitem"
                disabled={Boolean(item.disabled)}
                title={item.title}
                onClick={() => {
                  if (item.disabled) return
                  setOpenStyle(null)
                  item.onClick?.()
                }}
              >
                {item.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </>
  )
}
