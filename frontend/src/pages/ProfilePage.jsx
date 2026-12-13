import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert } from '../components/Alert'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Icon } from '../components/Icons'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../context/ThemeContext'
import { authApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { compressAvatarImage } from '../utils/image'

function ProfileLinkRow({ to, icon, title, subtitle, badge }) {
  return (
    <Link to={to} className="mobile-profile-link">
      <div className="mobile-profile-link-main">
        <span className="mobile-profile-link-icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="mobile-profile-link-title">{title}</div>
          {subtitle && <div className="mobile-profile-link-sub">{subtitle}</div>}
        </div>
      </div>
      <div className="row-wrap" style={{ gap: '0.45rem', flexShrink: 0 }}>
        {badge}
        <Icon name="chevronRight" size={16} />
      </div>
    </Link>
  )
}

export function ProfilePage() {
  const { user, isAdmin, unreadCount, setUserProfile, logout } = useAuth()
  const { isDark } = useTheme()
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoFeedback, setPhotoFeedback] = useState('')

  useEffect(() => {
    if (!photoFeedback) return undefined
    const timer = setTimeout(() => setPhotoFeedback(''), 3000)
    return () => clearTimeout(timer)
  }, [photoFeedback])

  const handlePhotoSelected = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setPhotoError('')
    setPhotoFeedback('')
    setPhotoBusy(true)
    try {
      const compressedDataUrl = await compressAvatarImage(file, 256)
      const updatedUser = await authApi.updateProfilePhoto(compressedDataUrl)
      setUserProfile(updatedUser)
      setPhotoFeedback('Profile photo updated. It now appears in your sidebar and profile.')
    } catch (err) {
      setPhotoError(formatApiError(err, 'Unable to update profile photo'))
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleRemovePhoto = async () => {
    setPhotoError('')
    setPhotoFeedback('')
    setPhotoBusy(true)
    try {
      const updatedUser = await authApi.removeProfilePhoto()
      setUserProfile(updatedUser)
      setPhotoFeedback('Profile photo removed.')
    } catch (err) {
      setPhotoError(formatApiError(err, 'Unable to remove profile photo'))
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Profile &amp; Account</h1>
          <p className="page-subtitle">Manage your profile photo, theme, shortcuts, and security settings</p>
        </div>
      </div>

      <Alert tone="error" onDismiss={() => setPhotoError('')}>
        {photoError}
      </Alert>
      <Alert tone="success" onDismiss={() => setPhotoFeedback('')}>
        {photoFeedback}
      </Alert>

      <Card>
        <div className="stack-md">
          <div className="mobile-profile-hero" style={{ flexWrap: 'wrap' }}>
            <MemberAvatar
              name={user?.fullName || user?.username}
              src={user?.profilePhoto}
              tone={isAdmin ? 'cooking' : 'cleaning'}
              size={76}
            />
            <div style={{ minWidth: 0, flex: '1 1 200px' }}>
              <div className="row-wrap" style={{ gap: '0.5rem' }}>
                <h2 style={{ fontSize: 'var(--text-lg)', fontWeight: 700, margin: 0 }}>
                  {user?.fullName || user?.username}
                </h2>
                <Badge tone={isAdmin ? 'cooking' : 'info'}>
                  {isAdmin ? 'ADMIN' : 'MEMBER'}
                </Badge>
              </div>
              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
                Username: <span className="mono">{user?.username || '—'}</span>
              </div>
              {user?.memberCode && (
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                  Member ID: <span className="mono">{user.memberCode}</span>
                </div>
              )}
            </div>
            <div className="row-wrap" style={{ gap: '0.5rem' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoSelected}
                style={{ display: 'none' }}
                aria-label="Upload profile photo"
              />
              <Button
                variant="primary"
                size="sm"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                {photoBusy ? 'Saving...' : user?.profilePhoto ? 'Change Photo' : 'Add Photo'}
              </Button>
              {user?.profilePhoto && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={photoBusy}
                  onClick={handleRemovePhoto}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
          <p className="field-hint">
            Upload a JPG, PNG, or WebP photo. It is cropped square automatically and displayed in your sidebar.
          </p>
        </div>
      </Card>

      <Card title="Quick Access" icon="dish" noPadding>
        <div className="mobile-profile-list">
          <ProfileLinkRow
            to="/food"
            icon="food"
            title="Daily Night Food Log"
            subtitle="View today's meal plan or log food items"
          />
          <ProfileLinkRow
            to="/notifications"
            icon="bell"
            title="Notifications &amp; Alerts"
            subtitle={isAdmin ? 'Dispatch duty reminders & view SMS logs' : 'Check duty alerts and reminders'}
            badge={unreadCount > 0 ? <Badge tone="warning">{unreadCount} unread</Badge> : null}
          />
          <ProfileLinkRow
            to="/history"
            icon="history"
            title="Activity History"
            subtitle="Review cooking and cleaning audit feed"
          />
        </div>
      </Card>

      {isAdmin && (
        <Card title="Admin Management" icon="members" noPadding>
          <div className="mobile-profile-list">
            <ProfileLinkRow
              to="/members"
              icon="members"
              title="Members Directory"
              subtitle="Register members, logins, and rotation status"
              badge={<Badge tone="cooking">Admin</Badge>}
            />
            <ProfileLinkRow
              to="/cooking"
              icon="cooking"
              title="Cooking Schedule Controls"
              subtitle="Generate rotations, reassign cooks, or override status"
            />
            <ProfileLinkRow
              to="/cleaning"
              icon="cleaning"
              title="Cleaning Schedule Controls"
              subtitle="Generate cleaner rotations or reassign duties"
            />
          </div>
        </Card>
      )}

      <Card title="Appearance" icon={isDark ? 'moon' : 'sun'} noPadding>
        <div className="mobile-profile-list">
          <div className="mobile-profile-link">
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name={isDark ? 'moon' : 'sun'} size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Theme Mode</div>
                <div className="mobile-profile-link-sub">
                  {isDark ? 'Dark Claymorphism active' : 'Light Claymorphism active'}
                </div>
              </div>
            </div>
            <ThemeToggle />
          </div>
        </div>
      </Card>

      <Card title="Account Settings" icon="lock" noPadding>
        <div className="mobile-profile-list">
          <ProfileLinkRow
            to="/account/password"
            icon="lock"
            title="Change Password"
            subtitle="Update your login password"
          />
        </div>
      </Card>

      <Button variant="danger" onClick={handleLogout} style={{ width: '100%' }}>
        <Icon name="logout" size={16} />
        Sign Out
      </Button>
    </div>
  )
}
