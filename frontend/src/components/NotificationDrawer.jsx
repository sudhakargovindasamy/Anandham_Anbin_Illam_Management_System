import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { notificationsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { formatTimestamp } from '../utils/date'
import { Alert } from './Alert'
import { Badge } from './Badge'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { Icon } from './Icons'
import { LoadingSpinner } from './LoadingSpinner'

export function NotificationDrawer({ open, onClose }) {
  const { user, isAdmin, unreadCount, setUnreadCount } = useAuth()
  const navigate = useNavigate()
  const [rendered, setRendered] = useState(open)
  const [visible, setVisible] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')

  const fetchNotifications = useCallback(async () => {
    if (!user?.memberId) {
      setNotifications([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await notificationsApi.my()
      setNotifications(data?.notifications || [])
      setUnreadCount(data?.unreadCount || 0)
    } catch (err) {
      setError(formatApiError(err, 'Failed to load notifications'))
    } finally {
      setLoading(false)
    }
  }, [user?.memberId, setUnreadCount])

  useEffect(() => {
    if (open) {
      setRendered(true)
      const frame = requestAnimationFrame(() => {
        setVisible(true)
      })
      fetchNotifications()
      return () => cancelAnimationFrame(frame)
    }
    setVisible(false)
    const timer = setTimeout(() => {
      setRendered(false)
    }, 260)
    return () => clearTimeout(timer)
  }, [open, fetchNotifications])

  useEffect(() => {
    if (!open) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const handleMarkRead = async (id) => {
    setBusyId(id)
    setError('')
    try {
      await notificationsApi.markRead(id)
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch (err) {
      setError(formatApiError(err, 'Unable to mark notification as read'))
    } finally {
      setBusyId(null)
    }
  }

  const handleOpenFullPage = () => {
    onClose()
    navigate('/notifications')
  }

  if (!rendered) return null

  return (
    <div
      className={`notif-drawer-backdrop ${visible ? 'is-open' : 'is-closing'}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
    >
      <aside
        className={`notif-drawer-panel ${visible ? 'is-open' : 'is-closing'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notif-drawer-header">
          <div className="row-wrap" style={{ gap: '0.55rem' }}>
            <span className="card-heading-icon" aria-hidden="true">
              <Icon name="bell" size={17} />
            </span>
            <div>
              <div className="row-wrap" style={{ gap: '0.45rem' }}>
                <h2 className="modal-title" style={{ margin: 0 }}>
                  Notifications
                </h2>
                {unreadCount > 0 && <Badge tone="warning">{unreadCount} unread</Badge>}
              </div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                In-app duty alerts and updates
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close notifications"
          >
            <Icon name="close" size={17} />
          </button>
        </div>

        <div className="notif-drawer-body">
          <Alert tone="error" onDismiss={() => setError('')}>
            {error}
          </Alert>

          {loading ? (
            <LoadingSpinner label="Loading notifications..." />
          ) : !user?.memberId ? (
            <EmptyState
              illustration="bell-quiet"
              title="Admin notification console"
              description="Open the full Notifications page to dispatch reminders and view SMS/in-app delivery logs."
            />
          ) : notifications.length === 0 ? (
            <EmptyState
              illustration="bell-quiet"
              title="No notifications yet"
              description="Cooking, cleaning, and reminder alerts will appear here."
            />
          ) : (
            <div className="stack-sm">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`duty-person-row ${n.read ? '' : 'duty-person-row-unread'}`.trim()}
                  style={{
                    gap: '0.65rem',
                    padding: '0.85rem 0.95rem',
                    alignItems: 'flex-start',
                  }}
                >
                  <div
                    className="stack-sm"
                    style={{ gap: '0.25rem', flex: '1 1 200px', minWidth: 0 }}
                  >
                    <div className="row-wrap" style={{ gap: '0.4rem' }}>
                      <strong style={{ fontSize: 'var(--text-sm)' }}>{n.title}</strong>
                      {!n.read && <Badge tone="warning">Unread</Badge>}
                      <Badge tone="neutral">{n.type}</Badge>
                    </div>
                    <p
                      style={{
                        fontSize: 'var(--text-sm)',
                        color: 'var(--color-text-secondary)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {n.message}
                    </p>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                      {formatTimestamp(n.createdAt)}
                    </span>
                  </div>
                  {!n.read && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyId === n.id}
                      onClick={() => handleMarkRead(n.id)}
                    >
                      {busyId === n.id ? 'Saving...' : 'Mark Read'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="notif-drawer-footer">
          {isAdmin ? (
            <Button variant="primary" size="sm" onClick={handleOpenFullPage}>
              Open Logs &amp; Reminders
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={handleOpenFullPage}>
              View Full Page
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </aside>
    </div>
  )
}
