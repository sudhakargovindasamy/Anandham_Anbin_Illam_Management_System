import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert } from '../components/Alert'
import { AppQrModal } from '../components/AppQrModal'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { InputField, SelectField } from '../components/FormFields'
import { Icon } from '../components/Icons'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { DataTable } from '../components/Table'
import { membersApi, signupRequestsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { formatDisplayDate, formatTimestamp, todayIsoDate } from '../utils/date'

export function MembersPage() {
  const [membersPage, setMembersPage] = useState(null)
  const [pendingRequests, setPendingRequests] = useState([])
  const [activeSignupRequestId, setActiveSignupRequestId] = useState(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [openMenu, setOpenMenu] = useState(null)
  const menuRef = useRef(null)
  const [editTarget, setEditTarget] = useState(null)
  const [credentialsTarget, setCredentialsTarget] = useState(null)
  const [credUsername, setCredUsername] = useState('')
  const [credPassword, setCredPassword] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const [formData, setFormData] = useState({
    memberCode: '',
    fullName: '',
    phoneNumber: '',
    registrationDate: todayIsoDate(),
    createLogin: true,
    username: '',
    initialPassword: 'Password@123',
  })

  const loadMembers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [data, reqs] = await Promise.all([
        membersApi.list({
          status: statusFilter || undefined,
          search: search.trim() || undefined,
          page,
          size: 12,
        }),
        signupRequestsApi.list('PENDING').catch(() => []),
      ])
      setMembersPage(data)
      setPendingRequests(reqs || [])
    } catch (err) {
      setError(err.message || 'Failed to load members')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, search, page])

  useEffect(() => {
    loadMembers()
  }, [loadMembers])

  const openCreateModal = () => {
    setActiveSignupRequestId(null)
    setFormData({
      memberCode: '',
      fullName: '',
      phoneNumber: '',
      registrationDate: todayIsoDate(),
      createLogin: true,
      username: '',
      initialPassword: 'Password@123',
    })
    setFormError('')
    setFieldErrors({})
    setCreateOpen(true)
  }

  const openCreateFromRequest = (req) => {
    setActiveSignupRequestId(req.id)
    setFormData({
      memberCode: req.memberCode || '',
      fullName: req.fullName || '',
      phoneNumber: req.phoneNumber || '',
      registrationDate: todayIsoDate(),
      createLogin: true,
      username: (req.memberCode || '').toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      initialPassword: 'Password@123',
    })
    setFormError('')
    setFieldErrors({})
    setCreateOpen(true)
  }

  const handleDismissRequest = async (req) => {
    setError('')
    setFeedback('')
    try {
      await signupRequestsApi.dismiss(req.id)
      setFeedback(`Dismissed sign-up request from ${req.fullName}.`)
      await loadMembers()
    } catch (err) {
      setError(formatApiError(err, 'Unable to dismiss sign-up request'))
    }
  }

  const openEditModal = (member) => {
    setFormData({
      memberCode: member.memberCode || '',
      fullName: member.fullName || '',
      phoneNumber: member.phoneNumber || '',
      registrationDate: member.registrationDate || todayIsoDate(),
      createLogin: false,
      username: '',
      initialPassword: '',
    })
    setFormError('')
    setFieldErrors({})
    setEditTarget(member)
  }

  const openCredentialsModal = (member) => {
    setCredentialsTarget(member)
    setCredUsername(member.username || '')
    setCredPassword('')
    setFormError('')
    setFieldErrors({})
  }

  const handleCredentialsSubmit = async (event) => {
    event.preventDefault()
    if (!credentialsTarget) return
    setFormBusy(true)
    setFormError('')
    setFieldErrors({})
    try {
      await membersApi.updateCredentials(credentialsTarget.id, {
        username: credUsername.trim(),
        password: credPassword,
      })
      setCredentialsTarget(null)
      setFeedback(`Updated login credentials for ${credentialsTarget.fullName}.`)
      await loadMembers()
    } catch (err) {
      setFormError(formatApiError(err, 'Unable to update login credentials'))
      setFieldErrors(err.fieldErrors || {})
    } finally {
      setFormBusy(false)
    }
  }

  const handleCreateSubmit = async (event) => {
    event.preventDefault()
    setFormBusy(true)
    setFormError('')
    setFieldErrors({})
    try {
      await membersApi.create({
        memberCode: formData.memberCode.trim(),
        fullName: formData.fullName.trim(),
        phoneNumber: formData.phoneNumber.trim(),
        registrationDate: formData.registrationDate || null,
        username: formData.createLogin ? formData.username.trim() : null,
        initialPassword: formData.createLogin ? formData.initialPassword : null,
      })
      if (activeSignupRequestId) {
        await signupRequestsApi.markReviewed(activeSignupRequestId).catch(() => {})
        setActiveSignupRequestId(null)
      }
      setCreateOpen(false)
      setFeedback(`Registered member ${formData.fullName.trim()}.`)
      await loadMembers()
    } catch (err) {
      setFormError(err.message || 'Unable to register member')
      setFieldErrors(err.fieldErrors || {})
    } finally {
      setFormBusy(false)
    }
  }

  const handleEditSubmit = async (event) => {
    event.preventDefault()
    if (!editTarget) return
    setFormBusy(true)
    setFormError('')
    setFieldErrors({})
    try {
      await membersApi.update(editTarget.id, {
        memberCode: formData.memberCode.trim(),
        fullName: formData.fullName.trim(),
        phoneNumber: formData.phoneNumber.trim(),
      })
      setEditTarget(null)
      setFeedback(`Updated member ${formData.fullName.trim()}.`)
      await loadMembers()
    } catch (err) {
      setFormError(err.message || 'Unable to update member')
      setFieldErrors(err.fieldErrors || {})
    } finally {
      setFormBusy(false)
    }
  }

  const handleToggleStatus = async (member) => {
    setError('')
    setFeedback('')
    try {
      if (member.status === 'ACTIVE') {
        await membersApi.deactivate(member.id)
        setFeedback(`Deactivated ${member.fullName}. History is preserved and login disabled.`)
      } else {
        await membersApi.activate(member.id)
        setFeedback(`Reactivated ${member.fullName}.`)
      }
      await loadMembers()
    } catch (err) {
      setError(err.message || 'Unable to change member status')
    }
  }

  const handleToggleFinanceManager = async (member) => {
    setError('')
    setFeedback('')
    try {
      const enabling = !member.financeManager
      await membersApi.setFinanceManager(member.id, enabling)
      setFeedback(
        enabling
          ? `${member.fullName} now has full Billing & Expense access (replacing any previous holder).`
          : `Removed Billing & Expense access from ${member.fullName}.`
      )
      await loadMembers()
    } catch (err) {
      setError(formatApiError(err, 'Unable to update Billing & Expense role'))
    }
  }

  useEffect(() => {
    if (!openMenu) return undefined
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpenMenu(null)
      }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpenMenu(null)
    }
    const onClose = () => setOpenMenu(null)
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
  }, [openMenu])

  const toggleMemberMenu = (event, member) => {
    event.stopPropagation()
    if (openMenu?.member?.id === member.id) {
      setOpenMenu(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const menuWidth = 210
    const menuHeight = 160
    const openUp = window.innerHeight - rect.bottom < menuHeight + 12
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12))
    setOpenMenu({
      member,
      style: {
        position: 'fixed',
        left,
        width: menuWidth,
        ...(openUp
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      },
    })
  }

  const currentFinanceManager = (membersPage?.content || []).find((m) => m.financeManager)

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Hostel Members</h1>
          <p className="page-subtitle">
            Register students, manage login accounts, toggle rotation eligibility, and delegate Billing &amp; Expense access
          </p>
        </div>
        <div className="row-wrap">
          <Button variant="secondary" onClick={() => setQrModalOpen(true)}>
            Share App QR
          </Button>
          <Button onClick={openCreateModal}>+ Register Member</Button>
        </div>
      </div>

      {currentFinanceManager && (
        <Alert tone="info">
          Billing &amp; Expense Manager: <strong>{currentFinanceManager.fullName}</strong> (
          {currentFinanceManager.memberCode}) has admin-level access to Billing and Expense only.
        </Alert>
      )}

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {pendingRequests.length > 0 && (
        <Card
          title="Pending Sign-Up Requests"
          subtitle="Submitted by unregistered members from the login page"
          icon="bell"
          actions={<Badge tone="warning">{pendingRequests.length} Pending</Badge>}
        >
          <div className="stack-sm">
            {pendingRequests.map((req) => (
              <div key={req.id} className="duty-person-row duty-person-row-unread">
                <div className="duty-person-main">
                  <MemberAvatar name={req.fullName} tone="cooking" size={34} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{req.fullName}</div>
                    <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                      ID: {req.memberCode} · Phone: {req.phoneNumber} · {formatTimestamp(req.createdAt)}
                    </div>
                  </div>
                </div>
                <div className="row-wrap" style={{ gap: '0.5rem' }}>
                  <Button size="sm" onClick={() => openCreateFromRequest(req)}>
                    + Register Member
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => handleDismissRequest(req)}>
                    Dismiss
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="row-wrap" style={{ alignItems: 'end' }}>
          <div style={{ flex: '1 1 240px' }}>
            <InputField
              label="Search"
              name="search"
              placeholder="Name, member ID, or phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <SelectField
              label="Status"
              name="statusFilter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(0)
              }}
            >
              <option value="">All Members</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </SelectField>
          </div>
        </div>
      </Card>

      <div className="mobile-only">
        {loading ? (
          <Card>
            <LoadingSpinner label="Loading members..." />
          </Card>
        ) : (membersPage?.content || []).length === 0 ? (
          <Card>
            <EmptyState illustration="roster" title="No matching members found" />
          </Card>
        ) : (
          <div className="mobile-feed-list">
            {(membersPage?.content || []).map((r) => (
              <div key={r.id} className="mobile-feed-card">
                <div className="mobile-feed-head">
                  <div className="duty-person-main">
                    {r.profilePhoto ? (
                      <button
                        type="button"
                        onClick={() => setPhotoPreview({ name: r.fullName, src: r.profilePhoto })}
                        style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex' }}
                        aria-label={`View photo of ${r.fullName}`}
                      >
                        <MemberAvatar
                          name={r.fullName}
                          src={r.profilePhoto}
                          tone={r.status === 'ACTIVE' ? 'cooking' : 'neutral'}
                          size={34}
                        />
                      </button>
                    ) : (
                      <MemberAvatar
                        name={r.fullName}
                        tone={r.status === 'ACTIVE' ? 'cooking' : 'neutral'}
                        size={34}
                      />
                    )}
                    <div>
                      <div className="row-wrap" style={{ gap: '0.35rem', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                          {r.fullName}
                        </span>
                        {r.financeManager && <Badge tone="info">Finance Manager</Badge>}
                      </div>
                      <div className="mono mobile-feed-meta">
                        {r.memberCode} · {r.phoneNumber}
                      </div>
                    </div>
                  </div>
                  <Badge tone={r.status === 'ACTIVE' ? 'success' : 'neutral'}>{r.status}</Badge>
                </div>

                <div className="mobile-feed-meta" style={{ marginTop: '0.55rem' }}>
                  Login:{' '}
                  <span className="mono">{r.username || 'None'}</span> · Joined{' '}
                  {formatDisplayDate(r.registrationDate)}
                </div>

                <div className="mobile-feed-actions">
                  <Button variant="secondary" size="sm" onClick={() => openEditModal(r)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openCredentialsModal(r)}>
                    {r.hasLoginAccount ? 'Reset Login' : 'Set Login'}
                  </Button>
                  {r.status === 'ACTIVE' && r.hasLoginAccount && (
                    <Button
                      variant={r.financeManager ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => handleToggleFinanceManager(r)}
                    >
                      {r.financeManager ? 'Remove Finance Role' : 'Assign Finance Role'}
                    </Button>
                  )}
                  <Button
                    variant={r.status === 'ACTIVE' ? 'danger' : 'ghost'}
                    size="sm"
                    onClick={() => handleToggleStatus(r)}
                  >
                    {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))}

            {membersPage && membersPage.totalPages > 1 && (
              <div className="mobile-feed-card">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <span className="mobile-feed-meta">
                    Page {membersPage.page + 1} of {membersPage.totalPages}
                  </span>
                  <div className="row-wrap">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={membersPage.first}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={membersPage.last}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="desktop-only">
      <Card title={`Directory (${membersPage?.totalElements ?? 0})`} icon="members" noPadding>
        {loading ? (
          <div style={{ padding: '0 1.25rem' }}>
            <LoadingSpinner label="Loading members..." />
          </div>
        ) : (
          <>
            <DataTable
              rowKey={(r) => r.id}
              rows={membersPage?.content || []}
              emptyTitle="No matching members found"
              emptyIllustration="roster"
              columns={[
                {
                  key: 'memberCode',
                  header: 'Member ID',
                  render: (r) => <span className="mono">{r.memberCode}</span>,
                },
                {
                  key: 'fullName',
                  header: 'Full Name',
                  render: (r) => (
                    <div className="row-wrap" style={{ gap: '0.5rem' }}>
                      {r.profilePhoto ? (
                        <button
                          type="button"
                          onClick={() => setPhotoPreview({ name: r.fullName, src: r.profilePhoto })}
                          style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex' }}
                          aria-label={`View photo of ${r.fullName}`}
                        >
                          <MemberAvatar
                            name={r.fullName}
                            src={r.profilePhoto}
                            tone={r.status === 'ACTIVE' ? 'cooking' : 'neutral'}
                            size={28}
                          />
                        </button>
                      ) : (
                        <MemberAvatar
                          name={r.fullName}
                          tone={r.status === 'ACTIVE' ? 'cooking' : 'neutral'}
                          size={28}
                        />
                      )}
                      <div className="row-wrap" style={{ gap: '0.35rem', alignItems: 'center' }}>
                        <span style={{ fontWeight: 500 }}>{r.fullName}</span>
                        {r.financeManager && <Badge tone="info">Finance</Badge>}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'phoneNumber',
                  header: 'Phone',
                  render: (r) => <span className="mono">{r.phoneNumber}</span>,
                },
                {
                  key: 'username',
                  header: 'Login Account',
                  render: (r) =>
                    r.username ? (
                      <span className="mono">{r.username}</span>
                    ) : (
                      <span style={{ color: 'var(--color-text-muted)' }}>None</span>
                    ),
                },
                {
                  key: 'registrationDate',
                  header: 'Joined',
                  render: (r) => formatDisplayDate(r.registrationDate),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => (
                    <Badge tone={r.status === 'ACTIVE' ? 'success' : 'neutral'}>{r.status}</Badge>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div className="member-actions-cell">
                      <Button variant="secondary" size="sm" onClick={() => openEditModal(r)}>
                        Edit
                      </Button>
                      <button
                        type="button"
                        className={`member-menu-trigger ${openMenu?.member?.id === r.id ? 'active' : ''}`}
                        aria-label={`More actions for ${r.fullName}`}
                        aria-expanded={openMenu?.member?.id === r.id}
                        onClick={(e) => toggleMemberMenu(e, r)}
                      >
                        <Icon name="more" size={16} />
                      </button>
                    </div>
                  ),
                },
              ]}
            />
            {membersPage && membersPage.totalPages > 1 && (
              <div
                className="row-wrap"
                style={{
                  justifyContent: 'space-between',
                  padding: '0.85rem 1.25rem',
                  borderTop: '1px solid var(--color-border)',
                }}
              >
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  Page {membersPage.page + 1} of {membersPage.totalPages}
                </span>
                <div className="row-wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={membersPage.first}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={membersPage.last}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
      </div>

      {openMenu && (
        <div
          ref={menuRef}
          className="phone-more-menu member-row-menu"
          style={openMenu.style}
          role="menu"
        >
          <button
            type="button"
            className="phone-more-item member-menu-item"
            role="menuitem"
            onClick={() => {
              const target = openMenu.member
              setOpenMenu(null)
              openCredentialsModal(target)
            }}
          >
            {openMenu.member.hasLoginAccount ? 'Reset Login' : 'Set Login'}
          </button>
          {openMenu.member.status === 'ACTIVE' && openMenu.member.hasLoginAccount && (
            <button
              type="button"
              className="phone-more-item member-menu-item"
              role="menuitem"
              onClick={() => {
                const target = openMenu.member
                setOpenMenu(null)
                handleToggleFinanceManager(target)
              }}
            >
              {openMenu.member.financeManager ? 'Remove Finance Role' : 'Assign Finance Role'}
            </button>
          )}
          <div className="phone-more-divider" />
          <button
            type="button"
            className={`phone-more-item member-menu-item ${
              openMenu.member.status === 'ACTIVE' ? 'danger' : 'success'
            }`}
            role="menuitem"
            onClick={() => {
              const target = openMenu.member
              setOpenMenu(null)
              handleToggleStatus(target)
            }}
          >
            {openMenu.member.status === 'ACTIVE' ? 'Deactivate Member' : 'Activate Member'}
          </button>
        </div>
      )}

      <AppQrModal open={qrModalOpen} onClose={() => setQrModalOpen(false)} />

      <Modal
        open={createOpen}
        title="Register Hostel Member"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={formBusy}>
              Cancel
            </Button>
            <Button type="submit" form="create-member-form" disabled={formBusy}>
              {formBusy ? 'Registering...' : 'Register Member'}
            </Button>
          </>
        }
      >
        <form id="create-member-form" className="stack-md" onSubmit={handleCreateSubmit}>
          <Alert tone="error">{formError}</Alert>
          <div className="grid-two-col">
            <InputField
              label="Member ID"
              name="memberCode"
              value={formData.memberCode}
              onChange={(e) => setFormData((d) => ({ ...d, memberCode: e.target.value }))}
              error={fieldErrors.memberCode}
              placeholder="ANF-010"
              required
            />
            <InputField
              label="Registration Date"
              name="registrationDate"
              type="date"
              value={formData.registrationDate}
              onChange={(e) => setFormData((d) => ({ ...d, registrationDate: e.target.value }))}
            />
          </div>
          <InputField
            label="Full Name"
            name="fullName"
            value={formData.fullName}
            onChange={(e) => setFormData((d) => ({ ...d, fullName: e.target.value }))}
            error={fieldErrors.fullName}
            placeholder="Student full name"
            required
          />
          <InputField
            label="Phone Number"
            name="phoneNumber"
            value={formData.phoneNumber}
            onChange={(e) => setFormData((d) => ({ ...d, phoneNumber: e.target.value }))}
            error={fieldErrors.phoneNumber}
            placeholder="9876543210"
            required
          />
          <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={formData.createLogin}
              onChange={(e) => setFormData((d) => ({ ...d, createLogin: e.target.checked }))}
            />
            <span>Provision member login account</span>
          </label>
          {formData.createLogin && (
            <div className="grid-two-col">
              <InputField
                label="Username"
                name="username"
                value={formData.username}
                onChange={(e) => setFormData((d) => ({ ...d, username: e.target.value }))}
                error={fieldErrors.username}
                minLength={3}
                required
              />
              <InputField
                label="Initial Password"
                name="initialPassword"
                type="password"
                value={formData.initialPassword}
                onChange={(e) => setFormData((d) => ({ ...d, initialPassword: e.target.value }))}
                error={fieldErrors.initialPassword}
                minLength={8}
                required
              />
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        title={`Edit Member (${editTarget?.memberCode || ''})`}
        onClose={() => setEditTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)} disabled={formBusy}>
              Cancel
            </Button>
            <Button type="submit" form="edit-member-form" disabled={formBusy}>
              {formBusy ? 'Saving...' : 'Save Changes'}
            </Button>
          </>
        }
      >
        <form id="edit-member-form" className="stack-md" onSubmit={handleEditSubmit}>
          <Alert tone="error">{formError}</Alert>
          <InputField
            label="Member ID"
            name="editMemberCode"
            value={formData.memberCode}
            onChange={(e) => setFormData((d) => ({ ...d, memberCode: e.target.value }))}
            error={fieldErrors.memberCode}
            required
          />
          <InputField
            label="Full Name"
            name="editFullName"
            value={formData.fullName}
            onChange={(e) => setFormData((d) => ({ ...d, fullName: e.target.value }))}
            error={fieldErrors.fullName}
            required
          />
          <InputField
            label="Phone Number"
            name="editPhoneNumber"
            value={formData.phoneNumber}
            onChange={(e) => setFormData((d) => ({ ...d, phoneNumber: e.target.value }))}
            error={fieldErrors.phoneNumber}
            required
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(credentialsTarget)}
        title={`${credentialsTarget?.hasLoginAccount ? 'Reset Login' : 'Set Login'} · ${credentialsTarget?.fullName || ''}`}
        onClose={() => setCredentialsTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCredentialsTarget(null)} disabled={formBusy}>
              Cancel
            </Button>
            <Button type="submit" form="credentials-member-form" disabled={formBusy}>
              {formBusy ? 'Saving...' : 'Save Credentials'}
            </Button>
          </>
        }
      >
        <form id="credentials-member-form" className="stack-md" onSubmit={handleCredentialsSubmit}>
          <Alert tone="error">{formError}</Alert>
          <InputField
            label="Username"
            name="credUsername"
            value={credUsername}
            onChange={(e) => setCredUsername(e.target.value)}
            error={fieldErrors.username}
            minLength={3}
            required
          />
          <InputField
            label="New Password"
            name="credPassword"
            type="password"
            value={credPassword}
            onChange={(e) => setCredPassword(e.target.value)}
            error={fieldErrors.password}
            minLength={8}
            hint="Minimum 8 characters. Active members can log in immediately."
            required
          />
        </form>
      </Modal>

      {photoPreview && (
        <div
          className="ig-story-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Photo of ${photoPreview.name}`}
          onClick={() => setPhotoPreview(null)}
        >
          <div className="ig-story-frame" onClick={(e) => e.stopPropagation()}>
            <div className="ig-story-header">
              <span className="ig-story-author-name">{photoPreview.name}</span>
              <button
                type="button"
                className="ig-story-icon-btn"
                onClick={() => setPhotoPreview(null)}
                aria-label="Close photo viewer"
              >
                ×
              </button>
            </div>
            <div className="ig-story-stage">
              <img src={photoPreview.src} alt={photoPreview.name} className="ig-story-media" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
