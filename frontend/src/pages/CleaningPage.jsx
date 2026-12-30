import { useCallback, useEffect, useState } from 'react'
import { Alert } from '../components/Alert'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { InputField, SelectField } from '../components/FormFields'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { RowActionsMenu } from '../components/RowActionsMenu'
import {
  StatusUpdateModal,
  assignmentStatusBadge,
} from '../components/ScheduleActionModals'
import { DataTable } from '../components/Table'
import { useAuth } from '../hooks/useAuth'
import { cleaningApi, membersApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { addDaysIso, formatDisplayDate, formatTimestamp, memberDateLockReason, todayIsoDate } from '../utils/date'

export function CleaningPage() {
  const { user, isAdmin, isMember, canManageFinance } = useAuth()
  const [myOnly, setMyOnly] = useState(false)
  const [assignments, setAssignments] = useState([])
  const [activeMembers, setActiveMembers] = useState([])
  const [preview, setPreview] = useState(null)
  const [startOption, setStartOption] = useState('TODAY')
  const [allowSameDayOverlap, setAllowSameDayOverlap] = useState(false)
  const [generating, setGenerating] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const [statusTarget, setStatusTarget] = useState(null)
  const [reassignTarget, setReassignTarget] = useState(null)
  const [reassignMemberId, setReassignMemberId] = useState('')
  const [reassignReason, setReassignReason] = useState('')
  const [reassignBusy, setReassignBusy] = useState(false)
  const [reassignError, setReassignError] = useState('')

  const [removeTarget, setRemoveTarget] = useState(null)
  const [removeReplacementId, setRemoveReplacementId] = useState('')
  const [removeReason, setRemoveReason] = useState('')
  const [removeBusy, setRemoveBusy] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const [postponeTarget, setPostponeTarget] = useState(null)
  const [postponeReason, setPostponeReason] = useState('')
  const [postponeBusy, setPostponeBusy] = useState(false)
  const [postponeError, setPostponeError] = useState('')

  const loadData = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const data = myOnly && isMember
        ? await cleaningApi.my()
        : await cleaningApi.list({
            from: addDaysIso(todayIsoDate(), -7),
            to: addDaysIso(todayIsoDate(), 60),
          })
      setAssignments((data || []).filter((r) => r.status !== 'REMOVED'))
    } catch (err) {
      setError(formatApiError(err, 'Failed to load cleaning assignments'))
    } finally {
      setLoading(false)
    }
  }, [myOnly, isMember])

  const loadAdminMetadata = useCallback(async () => {
    if (!isAdmin) return
    try {
      const [membersPage, previewData] = await Promise.all([
        membersApi.list({ status: 'ACTIVE', page: 0, size: 100 }),
        cleaningApi.preview(),
      ])
      setActiveMembers(membersPage?.content || [])
      setPreview(previewData)
    } catch {
      // Errors surfaced if action fails
    }
  }, [isAdmin])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    loadAdminMetadata()
  }, [loadAdminMetadata])

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 3000)
    return () => clearTimeout(timer)
  }, [feedback])

  const openReassignModal = (assignment) => {
    setReassignTarget(assignment)
    const candidate = activeMembers.find((m) => m.id !== assignment.member?.id)
    setReassignMemberId(String(candidate?.id || ''))
    setReassignReason('')
    setReassignError('')
  }

  const openRemoveModal = (assignment) => {
    setRemoveTarget(assignment)
    const candidate = activeMembers.find((m) => m.id !== assignment.member?.id)
    setRemoveReplacementId(String(candidate?.id || ''))
    setRemoveReason('')
    setRemoveError('')
  }

  const handleAutoGenerate = async () => {
    setError('')
    setFeedback('')
    setGenerating(true)
    try {
      const result = await cleaningApi.autoGenerate({
        startOption,
        allowSameDayOverlap,
      })
      const duration = Math.max(1, preview?.durationDays ?? activeMembers.length ?? result.createdCount)

      setFeedback(
        `Generated ${result.createdCount} cleaning assignment(s) across ${duration} day(s)` +
          (result.skippedCount > 0
            ? ` (${result.skippedCount} completed date(s) preserved).`
            : '.')
      )
      await Promise.all([loadData(), loadAdminMetadata()])
    } catch (err) {
      setError(formatApiError(err, 'Unable to generate cleaning schedule'))
    } finally {
      setGenerating(false)
    }
  }

  const handleStatusUpdate = async (id, payload) => {
    await cleaningApi.updateStatus(id, payload)
    setFeedback('Cleaning status updated.')
    await Promise.all([loadData(), loadAdminMetadata()])
  }

  const handleReassignSubmit = async (event) => {
    event.preventDefault()
    if (!reassignTarget) return
    if (!reassignMemberId) {
      setReassignError('Select an active member to exchange with.')
      return
    }
    if (!reassignReason.trim()) {
      setReassignError('Enter a reason for this exchange.')
      return
    }
    setReassignError('')
    setReassignBusy(true)
    try {
      await cleaningApi.reassign(reassignTarget.id, {
        newMemberId: Number(reassignMemberId),
        reason: reassignReason.trim(),
      })
      setReassignTarget(null)
      setFeedback(
        reassignSwapTarget
          ? `Swapped ${reassignTarget.assignmentDate} (${reassignTarget.member?.fullName}) with ${reassignSwapTarget.assignmentDate} (${reassignSwapTarget.member?.fullName}).`
          : `Cleaning assignment on ${reassignTarget.assignmentDate} reassigned.`
      )
      await Promise.all([loadData(), loadAdminMetadata()])
    } catch (err) {
      setReassignError(formatApiError(err, 'Unable to reassign cleaner'))
    } finally {
      setReassignBusy(false)
    }
  }

  const handleRemoveSubmit = async (event) => {
    event.preventDefault()
    if (!removeTarget) return
    if (!removeReplacementId) {
      setRemoveError('Select a replacement active member so this cleaning day stays covered.')
      return
    }
    if (!removeReason.trim()) {
      setRemoveError('Enter a reason for removal.')
      return
    }
    setRemoveError('')
    setRemoveBusy(true)
    try {
      const replacementId = Number(removeReplacementId)
      await cleaningApi.remove(removeTarget.id, {
        reason: removeReason.trim(),
        replacementMemberId: replacementId,
      })
      const removedDate = removeTarget.assignmentDate
      const replacementMember = activeMembers.find((m) => m.id === replacementId)
      const swappedTarget = removeSwapTarget
      setRemoveTarget(null)
      setFeedback(
        replacementMember && swappedTarget
          ? `Removed ${removeTarget.member?.fullName} on ${removedDate}, reassigned to ${replacementMember.fullName}, and moved ${removeTarget.member?.fullName} to ${swappedTarget.assignmentDate}.`
          : replacementMember
          ? `Removed ${removeTarget.member?.fullName} and reassigned ${removedDate} to ${replacementMember.fullName}.`
          : `Removed ${removeTarget.member?.fullName} and reassigned ${removedDate}.`
      )
      await Promise.all([loadData(), loadAdminMetadata()])
    } catch (err) {
      setRemoveError(formatApiError(err, 'Unable to remove cleaning assignment'))
    } finally {
      setRemoveBusy(false)
    }
  }

  const openPostponeModal = (assignment) => {
    setPostponeTarget(assignment)
    setPostponeReason('')
    if (assignment.assignmentDate !== todayIsoDate()) {
      setPostponeError(
        `Only today's cleaning duty (${todayIsoDate()}) can be postponed. Selected date is ${assignment.assignmentDate}.`
      )
    } else {
      setPostponeError('')
    }
  }

  const isPostponeBlocked = Boolean(postponeTarget && postponeTarget.assignmentDate !== todayIsoDate())

  const handlePostponeSubmit = async (event) => {
    event.preventDefault()
    if (!postponeTarget) return
    if (postponeTarget.assignmentDate !== todayIsoDate()) {
      setPostponeError(
        `Only today's cleaning duty (${todayIsoDate()}) can be postponed. Selected date is ${postponeTarget.assignmentDate}.`
      )
      return
    }
    setPostponeError('')
    setPostponeBusy(true)
    try {
      const shifted = await cleaningApi.postpone(postponeTarget.id, {
        reason: postponeReason.trim() || undefined,
      })
      const count = Array.isArray(shifted) ? shifted.length : 1
      setPostponeTarget(null)
      setFeedback(
        `Postponed ${postponeTarget.assignmentDate} to next day — shifted ${count} pending cleaning ${
          count === 1 ? 'duty' : 'duties'
        } forward by 1 day.`
      )
      await Promise.all([loadData(), loadAdminMetadata()])
    } catch (err) {
      setPostponeError(formatApiError(err, 'Unable to postpone cleaning duty'))
    } finally {
      setPostponeBusy(false)
    }
  }

  const hasEarlierPending = (assignment) => {
    if (assignment.status !== 'PENDING') return false
    return assignments.some(
      (other) => other.status === 'PENDING' && other.assignmentDate < assignment.assignmentDate
    )
  }

  const canUpdateAssignment = (assignment) => {
    if (assignment.status === 'REMOVED') return false
    if (isAdmin) return true
    const isAssigned = Boolean(user?.memberId && assignment.member?.id === user.memberId)
    return (
      isAssigned &&
      assignment.status !== 'COMPLETED' &&
      !hasEarlierPending(assignment) &&
      assignment.assignmentDate === todayIsoDate()
    )
  }

  const getMemberLockHint = (assignment) => {
    if (isAdmin || assignment.status !== 'PENDING') return ''
    const isAssigned = Boolean(user?.memberId && assignment.member?.id === user.memberId)
    if (!isAssigned) return ''
    const dateLock = memberDateLockReason(assignment.assignmentDate)
    if (dateLock) return dateLock
    if (hasEarlierPending(assignment)) return 'Complete today / earlier day first'
    return ''
  }

  const eligibleReplacements = reassignTarget
    ? activeMembers.filter((m) => m.id !== reassignTarget.member?.id)
    : []

  const findSwapTarget = (targetAssignment, selectedMemberId) => {
    if (!targetAssignment || !selectedMemberId) return null
    const candidateId = Number(selectedMemberId)
    return (
      assignments.find(
        (a) =>
          a.status === 'PENDING' &&
          a.member?.id === candidateId &&
          a.id !== targetAssignment.id &&
          a.assignmentDate > targetAssignment.assignmentDate
      ) ||
      assignments.find(
        (a) =>
          a.status === 'PENDING' &&
          a.member?.id === candidateId &&
          a.id !== targetAssignment.id
      ) ||
      null
    )
  }

  const reassignSwapTarget = findSwapTarget(reassignTarget, reassignMemberId)
  const removeSwapTarget = findSwapTarget(removeTarget, removeReplacementId)

  const eligibleRemoveReplacements = removeTarget
    ? activeMembers.filter((m) => m.id !== removeTarget.member?.id)
    : []

  const activeCount = preview?.activeMemberCount ?? activeMembers.length
  const durationDays = preview?.durationDays ?? activeCount
  const todayStr = preview?.todayDate || todayIsoDate()
  const tomorrowStr = preview?.tomorrowDate || addDaysIso(todayIsoDate(), 1)
  const selectedStartDate = startOption === 'TOMORROW' ? tomorrowStr : todayStr
  const selectedEndDate = durationDays > 0 ? addDaysIso(selectedStartDate, durationDays - 1) : selectedStartDate
  const futurePendingForSelection =
    startOption === 'TOMORROW'
      ? preview?.futurePendingFromTomorrowCount ?? 0
      : preview?.futurePendingFromTodayCount ?? 0

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Cleaning Schedule</h1>
          <p className="page-subtitle">
            One active eligible member per day, generated strictly in round-robin rotation order
          </p>
        </div>
      </div>

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {!myOnly && preview?.overduePendingCount > 0 && (
        <Alert tone="error">
          Overdue cleaning on {formatDisplayDate(preview.earliestOverdueDate)} (
          {preview.earliestOverdueMemberName}) is still Pending. Every day must be completed before
          completing later shifts or generating a new schedule.
        </Alert>
      )}

      {!myOnly && preview?.todayStatus === 'PENDING' && (
        <Alert tone="warning">
          Today&apos;s cleaning duty ({preview.todayCleanerName}) is still Pending — it must be completed
          or reassigned to another active member before later dates can be closed.
        </Alert>
      )}

      {isAdmin && (
        <Card
          title="Generate / Reset Cleaning Schedule"
          subtitle="Automatically uses active registered members from PostgreSQL without modifying cooking duties or completed history"
          icon="cleaning"
          actions={
            <Badge tone="cleaning">
              {activeCount} Active Member{activeCount === 1 ? '' : 's'} · {durationDays} Day{durationDays === 1 ? '' : 's'}
            </Badge>
          }
        >
          <div className="stack-md">
            <div className="start-option-grid" role="radiogroup" aria-label="Schedule start date">
              <button
                type="button"
                role="radio"
                aria-checked={startOption === 'TODAY'}
                className={`start-option-card ${startOption === 'TODAY' ? 'selected' : ''}`}
                onClick={() => setStartOption('TODAY')}
                disabled={generating}
              >
                <div className="row-wrap" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Start Today</span>
                  <Badge tone={startOption === 'TODAY' ? 'cooking' : 'neutral'}>Option A</Badge>
                </div>
                <span className="mobile-feed-meta">
                  Begins {formatDisplayDate(todayStr)} ({todayStr})
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={startOption === 'TOMORROW'}
                className={`start-option-card ${startOption === 'TOMORROW' ? 'selected' : ''}`}
                onClick={() => setStartOption('TOMORROW')}
                disabled={generating}
              >
                <div className="row-wrap" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Start Tomorrow</span>
                  <Badge tone={startOption === 'TOMORROW' ? 'cooking' : 'neutral'}>Option B</Badge>
                </div>
                <span className="mobile-feed-meta">
                  Begins {formatDisplayDate(tomorrowStr)} ({tomorrowStr})
                </span>
              </button>
            </div>

            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="stack-sm" style={{ gap: '0.25rem' }}>
                <div style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                  Schedule window:{' '}
                  <strong>
                    {activeCount > 0
                      ? `${formatDisplayDate(selectedStartDate)} to ${formatDisplayDate(selectedEndDate)} (${durationDays} days)`
                      : 'Register active members to generate a schedule'}
                  </strong>
                </div>
                <div className="field-hint">
                  {futurePendingForSelection > 0
                    ? `${futurePendingForSelection} pending assignment(s) from ${formatDisplayDate(selectedStartDate)} onward will be reset; completed assignments stay preserved.`
                    : 'One-time setup: once all assigned cleaning duties are completed, the next rotation cycle auto-generates automatically.'}
                </div>
                <label className="row-wrap" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', cursor: 'pointer', marginTop: '0.2rem' }}>
                  <input
                    type="checkbox"
                    checked={allowSameDayOverlap}
                    onChange={(e) => setAllowSameDayOverlap(e.target.checked)}
                    disabled={generating}
                  />
                  <span>Allow same-day overlap with cooking cooks only if no non-cooking member is available</span>
                </label>
              </div>

              <Button
                onClick={handleAutoGenerate}
                disabled={generating || activeCount === 0 || (preview?.overduePendingCount ?? 0) > 0}
                title={
                  (preview?.overduePendingCount ?? 0) > 0
                    ? 'Complete all overdue cleaning duties before generating a new schedule'
                    : undefined
                }
              >
                {generating
                  ? 'Generating...'
                  : futurePendingForSelection > 0
                  ? 'Regenerate Cleaning Schedule'
                  : 'Generate Cleaning Schedule'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {isMember && (
        <div className="mobile-only">
          <Card>
            <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={myOnly}
                onChange={(e) => setMyOnly(e.target.checked)}
              />
              <span>Show only my cleaning duties</span>
            </label>
          </Card>
        </div>
      )}

      <div className="mobile-only">
        {loading ? (
          <Card>
            <LoadingSpinner label="Loading cleaning schedule..." />
          </Card>
        ) : assignments.length === 0 ? (
          <Card>
            <EmptyState
              illustration="clean-kitchen"
              title="No cleaning assignments in this range"
              description={
                isAdmin
                  ? 'Select Today or Tomorrow above to generate assignments.'
                  : 'No cleaning shifts found for the selected filter.'
              }
            />
          </Card>
        ) : (
          <div className="mobile-feed-list">
            {assignments.map((r) => {
              const isRemoved = r.status === 'REMOVED'
              const isToday = r.assignmentDate === todayIsoDate() && !isRemoved
              const isOverdue = r.assignmentDate < todayIsoDate() && r.status === 'PENDING'
              const isUpcoming = r.assignmentDate > todayIsoDate() && r.status === 'PENDING'
              return (
                <div
                  key={r.id}
                  className={`mobile-feed-card ${
                    isToday ? 'mobile-feed-card-cleaning-today' : isRemoved ? 'mobile-feed-card-removed' : ''
                  }`}
                >
                  <div className="mobile-feed-head">
                    <div>
                      <div className="row-wrap" style={{ gap: '0.4rem' }}>
                        <span style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                          {formatDisplayDate(r.assignmentDate)}
                        </span>
                        {isToday && <Badge tone="cleaning">Today</Badge>}
                        {isOverdue && <Badge tone="danger">Overdue</Badge>}
                        {isUpcoming && <Badge tone="neutral">Upcoming</Badge>}
                      </div>
                      <div className="mono mobile-feed-meta">{r.assignmentDate}</div>
                    </div>
                    {assignmentStatusBadge(r.status)}
                  </div>

                  <div className="duty-person-row" style={{ marginTop: '0.7rem' }}>
                    <div className="duty-person-main">
                      <MemberAvatar
                        name={r.member?.fullName}
                        src={r.member?.profilePhoto}
                        tone={isRemoved ? 'neutral' : 'cleaning'}
                        size={30}
                      />
                      <div>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: 'var(--text-sm)',
                            textDecoration: isRemoved ? 'line-through' : 'none',
                            color: isRemoved ? 'var(--color-text-muted)' : 'var(--color-text-primary)',
                          }}
                        >
                          {r.member?.fullName}
                        </div>
                        <div className="mono mobile-feed-meta">{r.member?.memberCode}</div>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: '0.35rem' }}>
                      {r.replacementSummary && <Badge tone="info">Reassigned</Badge>}
                      <Badge tone={isRemoved ? 'neutral' : 'cleaning'}>
                        {isRemoved ? 'Removed' : 'Cleaner'}
                      </Badge>
                    </div>
                  </div>

                  {(r.replacementSummary || r.notes || r.completedAt || r.removalReason) && (
                    <div className="mobile-feed-meta" style={{ marginTop: '0.6rem' }}>
                      {r.replacementSummary && (
                        <div style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>
                          {r.replacementSummary}
                        </div>
                      )}
                      {r.notes && !r.notes.startsWith('Replaced ') && !r.notes.startsWith('Swapped with ') && (
                        <div>Note: {r.notes}</div>
                      )}
                      {r.completedAt && <div>Completed: {formatTimestamp(r.completedAt)}</div>}
                      {isRemoved && (
                        <div>
                          Removed{r.removedByUsername ? ` by ${r.removedByUsername}` : ''}
                          {r.removedAt ? ` (${formatTimestamp(r.removedAt)})` : ''}
                          {r.removalReason ? `: ${r.removalReason}` : ''}
                        </div>
                      )}
                    </div>
                  )}

                  {(canUpdateAssignment(r) || (isAdmin && !isRemoved) || Boolean(getMemberLockHint(r)) || (canManageFinance && r.status === 'PENDING')) && (
                    <div className="mobile-feed-actions">
                      {canUpdateAssignment(r) && (
                        <Button
                          variant={isAdmin ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => setStatusTarget(r)}
                        >
                          {isAdmin ? 'Update Status' : 'Mark Completed'}
                        </Button>
                      )}
                      {isAdmin && r.status === 'PENDING' && (
                        <Button variant="ghost" size="sm" onClick={() => openReassignModal(r)}>
                          Reassign Cleaner
                        </Button>
                      )}
                      {canManageFinance && r.status === 'PENDING' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openPostponeModal(r)}
                        >
                          Postpone (+1 Day)
                        </Button>
                      )}
                      {isAdmin && r.status === 'PENDING' && (
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={activeMembers.length < 2}
                          title={activeMembers.length < 2 ? 'At least 2 active members are required to reassign' : undefined}
                          onClick={() => openRemoveModal(r)}
                        >
                          Remove
                        </Button>
                      )}
                      {getMemberLockHint(r) && (
                        <span className="mobile-feed-meta">{getMemberLockHint(r)}</span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="desktop-only">
        <Card
          title="Scheduled Cleaning Duties"
          icon="cleaning"
          actions={
            isMember ? (
              <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={myOnly}
                  onChange={(e) => setMyOnly(e.target.checked)}
                />
                <span>Show only my cleaning duties</span>
              </label>
            ) : undefined
          }
          noPadding
        >
          {loading ? (
            <div style={{ padding: '0 1.25rem' }}>
              <LoadingSpinner label="Loading cleaning schedule..." />
            </div>
          ) : (
            <DataTable
              rowKey={(r) => r.id}
              rows={assignments}
              emptyTitle="No cleaning assignments in this range"
              emptyDescription={
                isAdmin
                  ? 'Select Today or Tomorrow above to generate assignments.'
                  : 'No cleaning shifts found for the selected filter.'
              }
              emptyIllustration="clean-kitchen"
              columns={[
                {
                  key: 'assignmentDate',
                  header: 'Date',
                  render: (r) => (
                    <div className="stack-sm" style={{ gap: '0.2rem' }}>
                      <div className="row-wrap" style={{ gap: '0.4rem' }}>
                        <span style={{ fontWeight: 600 }}>{formatDisplayDate(r.assignmentDate)}</span>
                        {r.assignmentDate === todayIsoDate() && r.status !== 'REMOVED' && (
                          <Badge tone="cleaning">Today</Badge>
                        )}
                        {r.assignmentDate < todayIsoDate() && r.status === 'PENDING' && (
                          <Badge tone="danger">Overdue</Badge>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                        {r.assignmentDate}
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'member',
                  header: 'Assigned Cleaner',
                  render: (r) => {
                    const isRemoved = r.status === 'REMOVED'
                    return (
                      <div className="stack-sm" style={{ gap: '0.2rem' }}>
                        <div className="row-wrap" style={{ gap: '0.45rem' }}>
                          <MemberAvatar
                            name={r.member?.fullName}
                            src={r.member?.profilePhoto}
                            tone={isRemoved ? 'neutral' : 'cleaning'}
                            size={28}
                          />
                          <Badge tone={isRemoved ? 'neutral' : 'cleaning'}>
                            {isRemoved ? 'Removed' : 'Cleaner'}
                          </Badge>
                          <span
                            style={{
                              fontWeight: 500,
                              textDecoration: isRemoved ? 'line-through' : 'none',
                              color: isRemoved ? 'var(--color-text-muted)' : 'var(--color-text-primary)',
                            }}
                          >
                            {r.member?.fullName}
                          </span>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            ({r.member?.memberCode})
                          </span>
                          {r.replacementSummary && <Badge tone="info">Reassigned</Badge>}
                        </div>
                        {r.replacementSummary && (
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                            {r.replacementSummary}
                          </div>
                        )}
                      </div>
                    )
                  },
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => (
                    <div className="stack-sm" style={{ gap: '0.25rem' }}>
                      <div>{assignmentStatusBadge(r.status)}</div>
                      {r.completedAt && (
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                          {formatTimestamp(r.completedAt)}
                        </span>
                      )}
                      {r.status === 'REMOVED' && r.removedAt && (
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                          {formatTimestamp(r.removedAt)}
                        </span>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'notes',
                  header: 'Notes / Audit',
                  render: (r) =>
                    r.status === 'REMOVED' ? (
                      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                        Removed{r.removedByUsername ? ` by ${r.removedByUsername}` : ''}
                        {r.removalReason ? `: ${r.removalReason}` : ''}
                      </span>
                    ) : r.replacementSummary || r.notes ? (
                      <div className="stack-sm" style={{ gap: '0.2rem' }}>
                        {r.replacementSummary && (
                          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', fontWeight: 500 }}>
                            {r.replacementSummary}
                          </span>
                        )}
                        {r.notes && !r.notes.startsWith('Replaced ') && !r.notes.startsWith('Swapped with ') && (
                          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            {r.notes}
                          </span>
                        )}
                      </div>
                    ) : (
                      '—'
                    ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div className="member-actions-cell">
                      {canUpdateAssignment(r) && (
                        <Button
                          variant={isAdmin ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => setStatusTarget(r)}
                        >
                          {isAdmin ? 'Update Status' : 'Mark Completed'}
                        </Button>
                      )}
                      {getMemberLockHint(r) && (
                        <span className="mobile-feed-meta">{getMemberLockHint(r)}</span>
                      )}
                      {canManageFinance && r.status === 'PENDING' && (
                        <RowActionsMenu
                          label={`More actions for ${r.assignmentDate}`}
                          items={[
                            isAdmin && {
                              key: 'reassign',
                              label: 'Reassign Cleaner',
                              onClick: () => openReassignModal(r),
                            },
                            {
                              key: 'postpone',
                              label: 'Postpone (+1 Day)',
                              onClick: () => openPostponeModal(r),
                            },
                            isAdmin && {
                              key: 'remove',
                              label: 'Remove',
                              tone: 'danger',
                              dividerBefore: true,
                              disabled: activeMembers.length < 2,
                              title:
                                activeMembers.length < 2
                                  ? 'At least 2 active members are required to reassign'
                                  : undefined,
                              onClick: () => openRemoveModal(r),
                            },
                          ]}
                        />
                      )}
                    </div>
                  ),
                },
              ]}
            />
          )}
        </Card>
      </div>

      <StatusUpdateModal
        assignment={statusTarget}
        label="Cleaning"
        isAdmin={isAdmin}
        onClose={() => setStatusTarget(null)}
        onSubmit={handleStatusUpdate}
      />

      <Modal
        open={Boolean(reassignTarget)}
        title={`Reassign / Swap Cleaner (${reassignTarget?.assignmentDate || ''})`}
        onClose={() => setReassignTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReassignTarget(null)} disabled={reassignBusy}>
              Cancel
            </Button>
            <Button type="submit" form="reassign-cleaner-form" disabled={reassignBusy}>
              {reassignBusy
                ? 'Saving...'
                : reassignSwapTarget
                ? 'Confirm Swap'
                : 'Confirm Reassignment'}
            </Button>
          </>
        }
      >
        <form id="reassign-cleaner-form" className="stack-md" noValidate onSubmit={handleReassignSubmit}>
          <Alert tone="error">{reassignError}</Alert>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Current cleaner: <strong>{reassignTarget?.member?.fullName}</strong> (
            {formatDisplayDate(reassignTarget?.assignmentDate)})
          </p>
          <SelectField
            label="Exchange With Active Member"
            name="newMemberId"
            value={reassignMemberId}
            onChange={(e) => setReassignMemberId(e.target.value)}
            required
          >
            <option value="">Select member...</option>
            {eligibleReplacements.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName} ({m.memberCode})
              </option>
            ))}
          </SelectField>
          {reassignSwapTarget ? (
            <Alert tone="info">
              Two-way swap: <strong>{reassignSwapTarget.member?.fullName}</strong> takes{' '}
              <strong>{formatDisplayDate(reassignTarget?.assignmentDate)}</strong>, and{' '}
              <strong>{reassignTarget?.member?.fullName}</strong> moves to{' '}
              <strong>{formatDisplayDate(reassignSwapTarget.assignmentDate)}</strong>.
            </Alert>
          ) : (
            reassignMemberId && (
              <p className="field-hint">
                Selected member has no other pending duty right now, so only{' '}
                {formatDisplayDate(reassignTarget?.assignmentDate)} will be reassigned.
              </p>
            )
          )}
          <InputField
            label="Reason"
            name="reason"
            value={reassignReason}
            onChange={(e) => setReassignReason(e.target.value)}
            placeholder="e.g., Sudhakar is sick"
            hint="Both exchanged days and History will record this reason."
            maxLength={250}
            required
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(removeTarget)}
        title={`Remove & Reassign Cleaner (${removeTarget?.assignmentDate || ''})`}
        onClose={() => setRemoveTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoveTarget(null)} disabled={removeBusy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              type="submit"
              form="remove-cleaner-form"
              disabled={removeBusy || !removeReplacementId}
            >
              {removeBusy ? 'Saving...' : 'Remove & Reassign'}
            </Button>
          </>
        }
      >
        <form id="remove-cleaner-form" className="stack-md" noValidate onSubmit={handleRemoveSubmit}>
          <Alert tone="error">{removeError}</Alert>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Removing member: <strong>{removeTarget?.member?.fullName}</strong> (
            <span className="mono">{removeTarget?.member?.memberCode}</span>)
          </p>
          <SelectField
            label="Reassign This Day To"
            name="removeReplacementId"
            value={removeReplacementId}
            onChange={(e) => setRemoveReplacementId(e.target.value)}
            required
          >
            <option value="">Select replacement active member...</option>
            {eligibleRemoveReplacements.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName} ({m.memberCode})
              </option>
            ))}
          </SelectField>
          {removeSwapTarget && (
            <Alert tone="info">
              Two-way swap: <strong>{removeSwapTarget.member?.fullName}</strong> takes{' '}
              <strong>{formatDisplayDate(removeTarget?.assignmentDate)}</strong>, and{' '}
              <strong>{removeTarget?.member?.fullName}</strong> moves to{' '}
              <strong>{formatDisplayDate(removeSwapTarget.assignmentDate)}</strong>.
            </Alert>
          )}
          <InputField
            label="Reason for Removal"
            name="removeReason"
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            placeholder="e.g., Member unavailable / out of hostel"
            hint="Every cleaning day must remain assigned. The removed entry is logged to History."
            maxLength={500}
            required
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(postponeTarget)}
        title={
          isPostponeBlocked
            ? `Cannot Postpone (${postponeTarget?.assignmentDate || ''})`
            : `Postpone Cleaning (${postponeTarget?.assignmentDate || ''})`
        }
        onClose={() => setPostponeTarget(null)}
        footer={
          isPostponeBlocked ? (
            <Button variant="secondary" onClick={() => setPostponeTarget(null)}>
              OK
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setPostponeTarget(null)} disabled={postponeBusy}>
                Cancel
              </Button>
              <Button type="submit" form="postpone-clean-form" disabled={postponeBusy}>
                {postponeBusy ? 'Postponing...' : 'Postpone to Next Day'}
              </Button>
            </>
          )
        }
      >
        {isPostponeBlocked ? (
          <div className="stack-md">
            <Alert tone="warning">{postponeError}</Alert>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
              Postpone is allowed only on the scheduled day (today: <strong>{todayIsoDate()}</strong>).
            </p>
          </div>
        ) : (
          <form id="postpone-clean-form" className="stack-md" onSubmit={handlePostponeSubmit}>
            <Alert tone="error">{postponeError}</Alert>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
              This moves <strong>{formatDisplayDate(postponeTarget?.assignmentDate)}</strong>&apos;s cleaner (
              <strong>{postponeTarget?.member?.fullName}</strong>) to the next day and shifts all following pending
              cleaning duties forward by 1 day in the exact same order.
            </p>
            <InputField
              label="Reason (Optional)"
              name="postponeReason"
              value={postponeReason}
              onChange={(e) => setPostponeReason(e.target.value)}
              placeholder="e.g., Outside food / Hostel event"
              hint="Recorded in audit history and sent in member notifications."
              maxLength={250}
            />
          </form>
        )}
      </Modal>
    </div>
  )
}
