import { useCallback, useEffect, useState } from 'react'
import { Alert } from '../components/Alert'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { InputField, SelectField } from '../components/FormFields'
import { Icon } from '../components/Icons'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { useAuth } from '../hooks/useAuth'
import { complaintsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { formatTimestamp } from '../utils/date'

const CATEGORIES = [
  { value: 'FOOD', label: 'Food & Kitchen' },
  { value: 'CLEANING', label: 'Cleaning & Hygiene' },
  { value: 'MAINTENANCE', label: 'Maintenance / Room' },
  { value: 'BILLING', label: 'Billing / Expense' },
  { value: 'BEHAVIOR', label: 'Behavior / Discipline' },
  { value: 'OTHER', label: 'Other' },
]

const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'RESOLVED', label: 'Resolved' },
]

function categoryLabel(value) {
  return CATEGORIES.find((c) => c.value === value)?.label || value
}

function statusTone(status) {
  if (status === 'RESOLVED') return 'success'
  if (status === 'IN_REVIEW') return 'warning'
  return 'danger'
}

function statusLabel(status) {
  return STATUS_OPTIONS.find((s) => s.value === status)?.label || status
}

export function ComplaintsPage() {
  const { isAdmin } = useAuth()

  // Member private submit state
  const [category, setCategory] = useState('FOOD')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  // Admin inbox state (never loaded or rendered for non-ADMIN users)
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [activeComplaint, setActiveComplaint] = useState(null)
  const [editStatus, setEditStatus] = useState('OPEN')
  const [editNote, setEditNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadComplaints = useCallback(async () => {
    if (!isAdmin) return
    setLoading(true)
    setError('')
    try {
      const data = await complaintsApi.list(statusFilter || undefined)
      setComplaints(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(formatApiError(err, 'Unable to load complaints'))
    } finally {
      setLoading(false)
    }
  }, [isAdmin, statusFilter])

  useEffect(() => {
    if (isAdmin) {
      loadComplaints()
    }
  }, [isAdmin, loadComplaints])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFeedback('')

    if (subject.trim().length < 3) {
      setError('Please enter a short subject (at least 3 characters).')
      return
    }
    if (message.trim().length < 5) {
      setError('Please describe your complaint (at least 5 characters).')
      return
    }

    setSubmitting(true)
    try {
      const res = await complaintsApi.submit({
        category,
        subject: subject.trim(),
        message: message.trim(),
        anonymous,
      })
      setSubject('')
      setMessage('')
      setCategory('FOOD')
      setAnonymous(false)
      setFeedback(
        res?.message || 'Your confidential complaint has been sent privately to the Admin.'
      )
      if (isAdmin) {
        await loadComplaints()
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to submit complaint'))
    } finally {
      setSubmitting(false)
    }
  }

  const openComplaintModal = (item) => {
    setActiveComplaint(item)
    setEditStatus(item.status || 'OPEN')
    setEditNote(item.adminNote || '')
    setError('')
  }

  const handleSaveReview = async () => {
    if (!activeComplaint) return
    setSaving(true)
    setError('')
    try {
      await complaintsApi.update(activeComplaint.id, {
        status: editStatus,
        adminNote: editNote.trim() || null,
      })
      setActiveComplaint(null)
      setFeedback('Complaint status updated.')
      await loadComplaints()
    } catch (err) {
      setError(formatApiError(err, 'Unable to update complaint'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!activeComplaint) return
    if (!window.confirm('Permanently delete this complaint? This cannot be undone.')) return
    setDeleting(true)
    setError('')
    try {
      await complaintsApi.remove(activeComplaint.id)
      setActiveComplaint(null)
      setFeedback('Complaint deleted.')
      await loadComplaints()
    } catch (err) {
      setError(formatApiError(err, 'Unable to delete complaint'))
    } finally {
      setDeleting(false)
    }
  }

  const openCount = complaints.filter((c) => c.status === 'OPEN').length

  return (
    <div className="stack-lg page-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">Complaint Box</h1>
          <p className="page-subtitle">
            {isAdmin
              ? 'Private inbox visible strictly to the Admin. No members or Finance Managers can view this.'
              : 'Send a private complaint directly to the Admin. No one else can see what you submit.'}
          </p>
        </div>
        {isAdmin && (
          <Badge tone={openCount > 0 ? 'danger' : 'success'}>
            {openCount} Open
          </Badge>
        )}
      </div>

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {!isAdmin && (
        <Card title="Submit a Confidential Complaint" icon="shield">
          <form className="stack-md" onSubmit={handleSubmit}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.75rem 0.9rem',
                borderRadius: 'var(--radius-md, 12px)',
                background: 'var(--color-surface-muted, rgba(190, 30, 30, 0.06))',
                border: '1px solid var(--color-border)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-secondary)',
              }}
            >
              <Icon name="lock" size={16} />
              <span>
                <strong>100% Private:</strong> Only the Admin can read complaints. Other members and
                Finance Managers cannot view or access submitted complaints.
              </span>
            </div>

            <SelectField
              label="Category *"
              name="complaintCategory"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>

            <InputField
              label="Subject *"
              name="complaintSubject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary (e.g., Water heater issue in 2nd floor)"
              maxLength={160}
              required
            />

            <div className="field">
              <label className="field-label" htmlFor="complaint-message">
                Message *
              </label>
              <textarea
                id="complaint-message"
                className="input"
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your complaint clearly so the Admin can take action..."
                maxLength={2000}
                required
                style={{ resize: 'vertical' }}
              />
              <span className="field-hint">{message.length} / 2000 characters</span>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                cursor: 'pointer',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
              />
              <span>Submit anonymously (do not store my name with this complaint)</span>
            </label>

            <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Sending Privately...' : 'Send Privately to Admin'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isAdmin && (
        <Card
          title="Private Admin Complaint Inbox"
          subtitle="Strictly restricted to ADMIN role"
          icon="shield"
          actions={
            <div className="row-wrap" style={{ gap: '0.4rem' }}>
              {[
                { value: '', label: 'All' },
                ...STATUS_OPTIONS,
              ].map((opt) => (
                <Button
                  key={opt.value || 'ALL'}
                  type="button"
                  size="sm"
                  variant={statusFilter === opt.value ? 'primary' : 'secondary'}
                  onClick={() => setStatusFilter(opt.value)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          }
        >
          {loading ? (
            <LoadingSpinner label="Loading private complaints..." />
          ) : complaints.length === 0 ? (
            <p className="field-hint" style={{ textAlign: 'center', padding: '1.5rem 0', margin: 0 }}>
              No complaints found for this filter.
            </p>
          ) : (
            <div className="stack-sm">
              {complaints.map((item) => (
                <div
                  key={item.id}
                  style={{
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md, 12px)',
                    padding: '0.9rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    background: 'var(--color-surface)',
                  }}
                >
                  <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div className="row-wrap" style={{ gap: '0.45rem' }}>
                      <Badge tone={statusTone(item.status)}>{statusLabel(item.status)}</Badge>
                      <Badge tone="neutral">{categoryLabel(item.category)}</Badge>
                      <Badge tone={item.anonymous ? 'info' : 'cooking'}>
                        {item.anonymous
                          ? 'Anonymous'
                          : `${item.submittedByName}${item.submittedByMemberCode ? ` (${item.submittedByMemberCode})` : ''}`}
                      </Badge>
                    </div>
                    <span className="field-hint" style={{ margin: 0 }}>
                      {formatTimestamp(item.createdAt)}
                    </span>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: 'var(--text-md)' }}>{item.subject}</div>
                  <div
                    style={{
                      fontSize: 'var(--text-sm)',
                      color: 'var(--color-text-secondary)',
                      whiteSpace: 'pre-wrap',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.message}
                  </div>

                  {item.adminNote && (
                    <div className="field-hint" style={{ margin: 0 }}>
                      <strong>Admin note:</strong> {item.adminNote}
                    </div>
                  )}

                  <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => openComplaintModal(item)}
                    >
                      View &amp; Update
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(activeComplaint)}
        onClose={() => {
          if (!saving && !deleting) setActiveComplaint(null)
        }}
        title={activeComplaint?.subject || 'Complaint Details'}
        centered
        footer={
          <>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={saving || deleting}
              onClick={handleDelete}
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving || deleting}
              onClick={() => setActiveComplaint(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving || deleting}
              onClick={handleSaveReview}
            >
              {saving ? 'Saving...' : 'Save Update'}
            </Button>
          </>
        }
      >
        {activeComplaint && (
          <div className="stack-md">
            <div className="row-wrap" style={{ gap: '0.45rem' }}>
              <Badge tone="neutral">{categoryLabel(activeComplaint.category)}</Badge>
              <Badge tone={activeComplaint.anonymous ? 'info' : 'cooking'}>
                {activeComplaint.anonymous
                  ? 'Anonymous'
                  : `${activeComplaint.submittedByName}${activeComplaint.submittedByMemberCode ? ` (${activeComplaint.submittedByMemberCode})` : ''}`}
              </Badge>
              <span className="field-hint" style={{ margin: 0 }}>
                {formatTimestamp(activeComplaint.createdAt)}
              </span>
            </div>

            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-md, 12px)',
                background: 'var(--color-surface-muted, rgba(0,0,0,0.03))',
                border: '1px solid var(--color-border)',
                whiteSpace: 'pre-wrap',
                fontSize: 'var(--text-sm)',
                lineHeight: 1.6,
              }}
            >
              {activeComplaint.message}
            </div>

            <SelectField
              label="Status"
              name="editComplaintStatus"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>

            <div className="field">
              <label className="field-label" htmlFor="complaint-admin-note">
                Private Admin Note
              </label>
              <textarea
                id="complaint-admin-note"
                className="input"
                rows={3}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="Internal action taken (visible only to Admin)..."
                maxLength={1000}
                style={{ resize: 'vertical' }}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
