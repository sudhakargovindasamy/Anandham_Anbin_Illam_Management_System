import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert } from '../components/Alert'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { AppQrModal } from '../components/AppQrModal'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { PhotoCropModal } from '../components/PhotoCropModal'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../context/ThemeContext'
import { authApi, passkeyApi, pushApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { applyAppUpdate, checkRemoteAppVersion, formatBuildLabel } from '../utils/appUpdate'
import { validateImageFile } from '../utils/image'
import {
  getActivePushSubscription,
  isPushSupported,
  subscribeToPhonePush,
  unsubscribeFromPhonePush,
} from '../utils/push'
import {
  clearLocalPasskeyIfMatches,
  isPlatformBiometricAvailable,
  markLocalPasskey,
  registerPasskey,
  saveLastUsername,
} from '../utils/webauthn'

function ProfileLinkRow({ to, icon, title, subtitle, badge, onClick }) {
  return (
    <Link to={to} className="mobile-profile-link" onClick={onClick}>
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
  const { user, isAdmin, setUserProfile, logout } = useAuth()
  const { isDark } = useTheme()
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const [cropFile, setCropFile] = useState(null)
  const [cropError, setCropError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoFeedback, setPhotoFeedback] = useState('')
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false)
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false)
  const [phoneAlertsModalOpen, setPhoneAlertsModalOpen] = useState(false)
  const [appUpdateModalOpen, setAppUpdateModalOpen] = useState(false)
  const [complaintModalOpen, setComplaintModalOpen] = useState(false)
  const [bioModalOpen, setBioModalOpen] = useState(false)
  const [bioState, setBioState] = useState({
    supported: false,
    devices: [],
    busy: false,
    statusText: '',
    isError: false,
  })

  useEffect(() => {
    let active = true
    Promise.all([
      isPlatformBiometricAvailable().catch(() => false),
      passkeyApi.status().catch(() => []),
    ]).then(([supported, devices]) => {
      if (!active) return
      const list = Array.isArray(devices) ? devices : []
      if (list.length === 0) {
        markLocalPasskey(false)
      }
      setBioState((prev) => ({ ...prev, supported: Boolean(supported), devices: list }))
    })
    return () => {
      active = false
    }
  }, [])
  const [updateState, setUpdateState] = useState({
    checking: false,
    updating: false,
    availableVersion: '',
    statusText: '',
  })
  const [pushState, setPushState] = useState({
    supported: isPushSupported(),
    subscribed: false,
    busy: false,
    statusText: '',
    isError: false,
  })

  useEffect(() => {
    if (!isPushSupported()) return undefined
    let active = true
    Promise.all([
      getActivePushSubscription().catch(() => null),
      pushApi.status().catch(() => null),
    ]).then(([localSub, serverStatus]) => {
      if (!active) return
      const isOn = Boolean(localSub) && (serverStatus ? Number(serverStatus.subscriptionCount || 0) > 0 : true)
      setPushState((prev) => ({
        ...prev,
        subscribed: isOn,
      }))
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!photoFeedback) return undefined
    const timer = setTimeout(() => setPhotoFeedback(''), 3000)
    return () => clearTimeout(timer)
  }, [photoFeedback])

  const handlePhotoSelected = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setPhotoError('')
    setPhotoFeedback('')
    setCropError('')
    try {
      validateImageFile(file)
      setCropFile(file)
    } catch (err) {
      setPhotoError(formatApiError(err, 'Unable to read selected photo'))
    }
  }

  const handleApplyCroppedPhoto = async (compressedDataUrl) => {
    setCropError('')
    setPhotoError('')
    setPhotoFeedback('')
    setPhotoBusy(true)
    try {
      const updatedUser = await authApi.updateProfilePhoto(compressedDataUrl)
      setUserProfile(updatedUser)
      setCropFile(null)
      setPhotoFeedback('Profile photo updated. It now appears in your sidebar and profile.')
    } catch (err) {
      setCropError(formatApiError(err, 'Unable to update profile photo'))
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

  const handleCheckForUpdate = async () => {
    setUpdateState((prev) => ({ ...prev, checking: true, statusText: '' }))
    const result = await checkRemoteAppVersion()
    if (result.status === 'dev') {
      setUpdateState({
        checking: false,
        updating: false,
        availableVersion: '',
        statusText: 'Running local development build.',
      })
      return
    }
    if (result.status === 'error') {
      setUpdateState({
        checking: false,
        updating: false,
        availableVersion: '',
        statusText: 'Could not check right now. Please try again with internet.',
      })
      return
    }
    if (result.hasUpdate) {
      setUpdateState({
        checking: false,
        updating: false,
        availableVersion: result.remoteVersion,
        statusText: 'New version ready. Tap Update Now to install latest features.',
      })
      return
    }
    setUpdateState({
      checking: false,
      updating: false,
      availableVersion: '',
      statusText: 'You already have the latest version installed.',
    })
  }

  const handleApplyUpdate = async () => {
    setUpdateState((prev) => ({ ...prev, updating: true }))
    await applyAppUpdate(updateState.availableVersion)
  }

  const handleTogglePhoneAlerts = async () => {
    setPushState((prev) => ({ ...prev, busy: true, statusText: '', isError: false }))
    try {
      if (pushState.subscribed) {
        await unsubscribeFromPhonePush()
        setPushState((prev) => ({
          ...prev,
          subscribed: false,
          busy: false,
          statusText: 'Phone alerts turned off on this device.',
          isError: false,
        }))
      } else {
        await subscribeToPhonePush()
        setPushState((prev) => ({
          ...prev,
          subscribed: true,
          busy: false,
          statusText: 'Phone alerts turned ON! Cooking, cleaning & duty alerts will show in your notification bar.',
          isError: false,
        }))
      }
    } catch (err) {
      setPushState((prev) => ({
        ...prev,
        busy: false,
        statusText: formatApiError(err, 'Unable to change phone notification setting.'),
        isError: true,
      }))
    }
  }

  const handleTestPhoneAlert = async () => {
    setPushState((prev) => ({ ...prev, busy: true, statusText: '', isError: false }))
    try {
      const res = await pushApi.test()
      setPushState((prev) => ({
        ...prev,
        busy: false,
        statusText: res?.message || 'Test alert sent to this device.',
        isError: !(res?.sentCount > 0),
      }))
    } catch (err) {
      setPushState((prev) => ({
        ...prev,
        busy: false,
        statusText: formatApiError(err, 'Unable to send test notification.'),
        isError: true,
      }))
    }
  }

  const handleEnableBiometrics = async () => {
    setBioState((prev) => ({ ...prev, busy: true, statusText: '', isError: false }))
    try {
      await registerPasskey()
      if (user?.username) saveLastUsername(user.username)
      const list = await passkeyApi.status()
      setBioState((prev) => ({
        ...prev,
        devices: Array.isArray(list) ? list : [],
        busy: false,
        statusText: 'Face / Fingerprint Unlock enabled! Next time your session expires, tap Unlock on the Login screen.',
        isError: false,
      }))
    } catch (err) {
      setBioState((prev) => ({
        ...prev,
        busy: false,
        statusText: formatApiError(err, 'Unable to enable Face / Fingerprint unlock.'),
        isError: true,
      }))
    }
  }

  const handleRemoveBiometric = async (id) => {
    setBioState((prev) => ({ ...prev, busy: true, statusText: '', isError: false }))
    try {
      await passkeyApi.remove(id)
      const list = await passkeyApi.status()
      const next = Array.isArray(list) ? list : []
      clearLocalPasskeyIfMatches(id, next)
      setBioState((prev) => ({
        ...prev,
        devices: next,
        busy: false,
        statusText: 'Device biometric unlock removed.',
        isError: false,
      }))
    } catch (err) {
      setBioState((prev) => ({
        ...prev,
        busy: false,
        statusText: formatApiError(err, 'Unable to remove device.'),
        isError: true,
      }))
    }
  }

  return (
    <div className="stack-lg page-narrow">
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

      <div className="profile-hero-centered">
        {user?.profilePhoto ? (
          <button
            type="button"
            onClick={() => setPhotoViewerOpen(true)}
            style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', borderRadius: '9999px' }}
            aria-label="View profile photo fullscreen"
          >
            <MemberAvatar
              name={user?.fullName || user?.username}
              src={user?.profilePhoto}
              tone={isAdmin ? 'cooking' : 'cleaning'}
              size={88}
            />
          </button>
        ) : (
          <MemberAvatar
            name={user?.fullName || user?.username}
            tone={isAdmin ? 'cooking' : 'cleaning'}
            size={88}
          />
        )}
        <div className="profile-hero-identity">
          <div className="row-wrap" style={{ gap: '0.5rem', justifyContent: 'center' }}>
            <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, margin: 0 }}>
              {user?.fullName || user?.username}
            </h2>
            <Badge tone={isAdmin ? 'cooking' : 'info'}>
              {isAdmin ? 'ADMIN' : 'MEMBER'}
            </Badge>
          </div>
          <div className="profile-hero-meta">
            Username: <span className="mono">{user?.username || '—'}</span>
          </div>
          {user?.memberCode && (
            <div className="profile-hero-meta profile-hero-id">
              Member ID: <span className="mono">{user.memberCode}</span>
            </div>
          )}
        </div>
        <div className="row-wrap" style={{ gap: '0.5rem', justifyContent: 'center' }}>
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

      <PhotoCropModal
        open={Boolean(cropFile)}
        file={cropFile}
        busy={photoBusy}
        error={cropError}
        onClose={() => {
          if (!photoBusy) {
            setCropFile(null)
            setCropError('')
          }
        }}
        onApply={handleApplyCroppedPhoto}
      />

      {isAdmin && (
        <Card noPadding>
          <div className="mobile-profile-list">
            <button
              type="button"
              className="mobile-profile-link mobile-profile-toggle"
              aria-haspopup="dialog"
              aria-expanded={adminMenuOpen}
              onClick={() => setAdminMenuOpen(true)}
            >
              <div className="mobile-profile-link-main">
                <span className="mobile-profile-link-icon" aria-hidden="true">
                  <Icon name="members" size={18} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="mobile-profile-link-title">Admin Management</div>
                  <div className="mobile-profile-link-sub">Members, schedules &amp; app QR</div>
                </div>
              </div>
              <Icon name="chevronRight" size={16} />
            </button>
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

      <Card noPadding>
        <div className="mobile-profile-list">
          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            aria-haspopup="dialog"
            aria-expanded={phoneAlertsModalOpen}
            onClick={() => setPhoneAlertsModalOpen(true)}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="bell" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Phone Alerts</div>
                <div className="mobile-profile-link-sub">
                  {pushState.subscribed
                    ? 'Duty reminders ON in notification bar'
                    : 'Turn on mobile duty notifications'}
                </div>
              </div>
            </div>
            <div className="row-wrap" style={{ gap: '0.45rem', flexShrink: 0 }}>
              <Badge tone={pushState.subscribed ? 'success' : 'neutral'}>
                {pushState.subscribed ? 'ON' : 'OFF'}
              </Badge>
              <Icon name="chevronRight" size={16} />
            </div>
          </button>

          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            aria-haspopup="dialog"
            aria-expanded={bioModalOpen}
            onClick={() => setBioModalOpen(true)}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="fingerprint" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Face / Fingerprint Lock</div>
                <div className="mobile-profile-link-sub">
                  {bioState.devices.length > 0
                    ? `${bioState.devices.length} device(s) registered`
                    : 'Unlock without typing ID & password'}
                </div>
              </div>
            </div>
            <div className="row-wrap" style={{ gap: '0.45rem', flexShrink: 0 }}>
              <Badge tone={bioState.devices.length > 0 ? 'success' : 'neutral'}>
                {bioState.devices.length > 0 ? 'ON' : 'OFF'}
              </Badge>
              <Icon name="chevronRight" size={16} />
            </div>
          </button>

          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            aria-haspopup="dialog"
            aria-expanded={appUpdateModalOpen}
            onClick={() => setAppUpdateModalOpen(true)}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="download" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">App Update</div>
                <div className="mobile-profile-link-sub">
                  {updateState.availableVersion
                    ? 'New version ready to install'
                    : `Build: ${formatBuildLabel()}`}
                </div>
              </div>
            </div>
            <div className="row-wrap" style={{ gap: '0.45rem', flexShrink: 0 }}>
              {updateState.availableVersion && <Badge tone="warning">New</Badge>}
              <Icon name="chevronRight" size={16} />
            </div>
          </button>

          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle mobile-only-row"
            aria-haspopup="dialog"
            aria-expanded={complaintModalOpen}
            onClick={() => setComplaintModalOpen(true)}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="shield" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Complaint Box</div>
                <div className="mobile-profile-link-sub">
                  {isAdmin
                    ? 'View & resolve private complaints'
                    : 'Send private complaint to Admin'}
                </div>
              </div>
            </div>
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
      </Card>

      <Modal
        open={bioModalOpen}
        onClose={() => setBioModalOpen(false)}
        title="Face / Fingerprint Unlock"
        centered
        compact
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setBioModalOpen(false)}
            >
              Close
            </Button>
            {bioState.supported && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={bioState.busy}
                onClick={handleEnableBiometrics}
              >
                {bioState.busy ? 'Scanning...' : 'Add This Device'}
              </Button>
            )}
          </>
        }
      >
        <div className="stack-sm">
          <div className="row-wrap" style={{ gap: '0.5rem' }}>
            <Badge tone={bioState.devices.length > 0 ? 'success' : 'neutral'}>
              {bioState.devices.length > 0 ? 'Biometric ON' : 'Not Set Up'}
            </Badge>
          </div>
          <p className="field-hint" style={{ margin: 0, lineHeight: 1.55 }}>
            {bioState.supported
              ? 'Uses your device Face Unlock / Face ID / Fingerprint (your browser calls this a Passkey; zero face photos are saved on our server). Tap Add This Device once to unlock quickly without typing your password.'
              : 'Hardware Face / Fingerprint unlock requires HTTPS (or localhost) on a supported phone/browser.'}
          </p>
          {bioState.statusText && (
            <Alert tone={bioState.isError ? 'error' : 'success'}>{bioState.statusText}</Alert>
          )}
          {bioState.devices.length > 0 && (
            <div className="stack-sm" style={{ marginTop: '0.35rem' }}>
              {bioState.devices.map((dev) => (
                <div
                  key={dev.id}
                  className="row-between"
                  style={{
                    border: '1px solid var(--color-border)',
                    borderRadius: '10px',
                    padding: '0.55rem 0.75rem',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                      {dev.deviceLabel || 'Registered Device'}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={bioState.busy}
                    onClick={() => handleRemoveBiometric(dev.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={phoneAlertsModalOpen}
        onClose={() => setPhoneAlertsModalOpen(false)}
        title="Phone Notification Alerts"
        centered
        compact
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPhoneAlertsModalOpen(false)}
            >
              Close
            </Button>
            {pushState.supported && pushState.subscribed && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pushState.busy}
                onClick={handleTestPhoneAlert}
              >
                Send Test
              </Button>
            )}
            {pushState.supported && (
              <Button
                type="button"
                variant={pushState.subscribed ? 'secondary' : 'primary'}
                size="sm"
                disabled={pushState.busy}
                onClick={handleTogglePhoneAlerts}
              >
                {pushState.busy
                  ? 'Please wait...'
                  : pushState.subscribed
                    ? 'Turn Off'
                    : 'Turn On Alerts'}
              </Button>
            )}
          </>
        }
      >
        <div className="stack-sm">
          <div className="row-wrap" style={{ gap: '0.5rem' }}>
            <Badge tone={pushState.subscribed ? 'success' : 'neutral'}>
              {pushState.subscribed ? 'Alerts ON' : 'Alerts OFF'}
            </Badge>
          </div>
          <p className="field-hint" style={{ margin: 0, lineHeight: 1.55 }}>
            {pushState.supported
              ? pushState.subscribed
                ? 'Cooking, cleaning, and duty reminders will appear in your phone notification bar even when the app is closed.'
                : 'Tap "Turn On Alerts" once and allow permission to receive cooking, cleaning, and duty alerts directly in your phone notification bar.'
              : 'Open Anbin Illam in Chrome (Android) or add it to your Home Screen (iPhone) to enable notification alerts.'}
          </p>
          {pushState.statusText && (
            <Alert tone={pushState.isError ? 'error' : 'success'}>
              {pushState.statusText}
            </Alert>
          )}
        </div>
      </Modal>

      <Modal
        open={appUpdateModalOpen}
        onClose={() => setAppUpdateModalOpen(false)}
        title="App Update"
        centered
        compact
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAppUpdateModalOpen(false)}
            >
              Close
            </Button>
            {updateState.availableVersion ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={updateState.updating}
                onClick={handleApplyUpdate}
              >
                {updateState.updating ? 'Updating...' : 'Update Now'}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={updateState.checking || updateState.updating}
                onClick={handleCheckForUpdate}
              >
                {updateState.checking ? 'Checking...' : 'Check for Updates'}
              </Button>
            )}
          </>
        }
      >
        <div className="stack-sm">
          <div className="row-wrap" style={{ gap: '0.5rem' }}>
            <Badge tone={updateState.availableVersion ? 'warning' : 'success'}>
              {updateState.availableVersion ? 'Update Available' : 'Installed'}
            </Badge>
            <span className="field-hint" style={{ margin: 0 }}>
              Build: {formatBuildLabel()}
            </span>
          </div>
          <p className="field-hint" style={{ margin: 0, lineHeight: 1.55 }}>
            No need to rescan QR or reinstall. Tap Check for Updates or Update Now to load the
            latest features directly on this device.
          </p>
          {updateState.statusText && (
            <Alert tone={updateState.availableVersion ? 'warning' : 'info'}>
              {updateState.statusText}
            </Alert>
          )}
        </div>
      </Modal>

      <Modal
        open={complaintModalOpen}
        onClose={() => setComplaintModalOpen(false)}
        title="Complaint Box"
        centered
        compact
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setComplaintModalOpen(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                setComplaintModalOpen(false)
                navigate('/complaints')
              }}
            >
              {isAdmin ? 'Open Inbox' : 'Write Complaint'}
            </Button>
          </>
        }
      >
        <div className="stack-sm">
          <div className="row-wrap" style={{ gap: '0.5rem' }}>
            <Badge tone="info">Private · Admin Only</Badge>
          </div>
          <p className="field-hint" style={{ margin: 0, lineHeight: 1.55 }}>
            {isAdmin
              ? 'View, update status, add private notes, or delete complaints submitted by members. Only Admin can access this inbox.'
              : 'Send a confidential complaint directly to the Admin (with optional anonymous mode). No other member or Finance Manager can read it.'}
          </p>
        </div>
      </Modal>

      <Card noPadding>
        <div className="mobile-profile-list">
          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            aria-haspopup="dialog"
            aria-expanded={accountSettingsOpen}
            onClick={() => setAccountSettingsOpen(true)}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="lock" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Account Settings</div>
                <div className="mobile-profile-link-sub">Password &amp; security</div>
              </div>
            </div>
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
      </Card>

      <Modal
        open={adminMenuOpen}
        onClose={() => setAdminMenuOpen(false)}
        title="Admin Management"
        centered
        compact
        footer={
          <Button variant="secondary" size="sm" onClick={() => setAdminMenuOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="mobile-profile-list">
          <ProfileLinkRow
            to="/members"
            icon="members"
            title="Members Directory"
            subtitle="Register members, logins, and rotation status"
            badge={<Badge tone="cooking">Admin</Badge>}
            onClick={() => setAdminMenuOpen(false)}
          />
          <ProfileLinkRow
            to="/cooking"
            icon="cooking"
            title="Cooking Schedule Controls"
            subtitle="Generate rotations, reassign cooks, or override status"
            onClick={() => setAdminMenuOpen(false)}
          />
          <ProfileLinkRow
            to="/cleaning"
            icon="cleaning"
            title="Cleaning Schedule Controls"
            subtitle="Generate cleaner rotations or reassign duties"
            onClick={() => setAdminMenuOpen(false)}
          />
          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            onClick={() => {
              setAdminMenuOpen(false)
              setQrModalOpen(true)
            }}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="receipt" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Share App QR Code</div>
                <div className="mobile-profile-link-sub">Generate scannable install link</div>
              </div>
            </div>
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
      </Modal>

      <AppQrModal open={qrModalOpen} onClose={() => setQrModalOpen(false)} />

      <Modal
        open={accountSettingsOpen}
        onClose={() => setAccountSettingsOpen(false)}
        title="Account Settings"
        centered
        compact
        footer={
          <Button variant="secondary" size="sm" onClick={() => setAccountSettingsOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="mobile-profile-list">
          <button
            type="button"
            className="mobile-profile-link mobile-profile-toggle"
            onClick={() => {
              setAccountSettingsOpen(false)
              navigate('/account/password')
            }}
          >
            <div className="mobile-profile-link-main">
              <span className="mobile-profile-link-icon" aria-hidden="true">
                <Icon name="lock" size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="mobile-profile-link-title">Change Password</div>
                <div className="mobile-profile-link-sub">Update your login password</div>
              </div>
            </div>
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
      </Modal>

      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Button variant="danger" onClick={handleLogout}>
          <Icon name="logout" size={16} />
          Sign Out
        </Button>
      </div>

      {photoViewerOpen && user?.profilePhoto && (
        <div
          className="ig-story-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Profile photo fullscreen view"
          onClick={() => setPhotoViewerOpen(false)}
        >
          <div className="ig-story-frame" onClick={(e) => e.stopPropagation()}>
            <div className="ig-story-header">
              <span className="ig-story-author-name">{user?.fullName || user?.username}</span>
              <button
                type="button"
                className="ig-story-icon-btn"
                onClick={() => setPhotoViewerOpen(false)}
                aria-label="Close photo viewer"
              >
                ×
              </button>
            </div>
            <div className="ig-story-stage">
              <img src={user.profilePhoto} alt={user?.fullName || user?.username} className="ig-story-media" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
