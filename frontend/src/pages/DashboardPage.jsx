import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { Alert } from '../components/Alert'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { InputField } from '../components/FormFields'
import { Icon } from '../components/Icons'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { KpiStrip } from '../components/StatCard'
import { StoryStrip } from '../components/StoryStrip'
import { DataTable } from '../components/Table'
import { assignmentStatusBadge } from '../components/ScheduleActionModals'
import { useAuth } from '../hooks/useAuth'
import { cleaningApi, cookingApi, dashboardApi, foodApi, notificationsApi, signupRequestsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { addDaysIso, formatDisplayDate, memberDateLockReason, todayIsoDate } from '../utils/date'

function buildWhatsAppUrl(phoneNumber, dutyLabel) {
  const digits = String(phoneNumber || '').replace(/\D/g, '')
  if (!digits) return ''
  const text = `Anbin Illam: Reminder - Today is your ${dutyLabel} schedule.`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export function DashboardPage() {
  const { user, isAdmin, isMember, canManageFinance, unreadCount, setUnreadCount } = useAuth()
  const { openNotifications } = useOutletContext() || {}
  const [summary, setSummary] = useState(null)
  const [myCooking, setMyCooking] = useState([])
  const [myCleaning, setMyCleaning] = useState([])
  const [completeFoodDates, setCompleteFoodDates] = useState(() => new Set())
  const [recentAlerts, setRecentAlerts] = useState([])
  const [pendingSignupCount, setPendingSignupCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [mealModalOpen, setMealModalOpen] = useState(false)
  const [postponeOpen, setPostponeOpen] = useState(false)
  const [postponeCook, setPostponeCook] = useState(true)
  const [postponeClean, setPostponeClean] = useState(true)
  const [postponeReason, setPostponeReason] = useState('')
  const [postponeBusy, setPostponeBusy] = useState(false)
  const [postponeError, setPostponeError] = useState('')

  const loadDashboard = useCallback(async () => {
    setError('')
    try {
      const [summaryData, cookList, cleanList, foodList, notifData, signupReqs] = await Promise.all([
        dashboardApi.getSummary(),
        isMember ? cookingApi.my() : Promise.resolve([]),
        isMember ? cleaningApi.my() : Promise.resolve([]),
        isMember
          ? foodApi.list({ from: addDaysIso(todayIsoDate(), -7), to: addDaysIso(todayIsoDate(), 60) }).catch(() => [])
          : Promise.resolve([]),
        user?.memberId ? notificationsApi.my().catch(() => null) : Promise.resolve(null),
        isAdmin ? signupRequestsApi.list('PENDING').catch(() => []) : Promise.resolve([]),
      ])
      setSummary(summaryData)
      setMyCooking(cookList || [])
      setMyCleaning(cleanList || [])
      setCompleteFoodDates(
        new Set(
          (foodList || [])
            .filter(
              (r) =>
                r?.mealInfo?.trim() &&
                r?.items?.length > 0 &&
                r.items.every((item) => item.itemName?.trim() && item.quantityOrPortion?.trim())
            )
            .map((r) => r.assignmentDate)
        )
      )
      if (notifData) {
        setRecentAlerts(notifData.notifications || [])
        setUnreadCount(notifData.unreadCount || 0)
      }
      if (isAdmin) {
        setPendingSignupCount((signupReqs || []).length)
      }
    } catch (err) {
      setError(formatApiError(err, 'Failed to load dashboard summary'))
    } finally {
      setLoading(false)
    }
  }, [isAdmin, isMember, user?.memberId, setUnreadCount])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const showingTomorrow = Boolean(summary?.showingTomorrow)
  const activeDate = summary?.activeDutyDate || summary?.today
  const activeCooking = summary?.activeCooking ?? summary?.todayCooking
  const activeCleaning = summary?.activeCleaning ?? summary?.todayCleaning
  const activeFood = summary?.activeFood ?? summary?.todayFood

  const todayTotal = (summary?.todayPendingCount ?? 0) + (summary?.todayCompletedCount ?? 0)
  const dayLabel = showingTomorrow ? "Tomorrow's" : "Today's"

  const isActiveCook = Boolean(
    user?.memberId &&
      activeCooking?.cooks?.some((slot) => slot.member?.id === user.memberId)
  )
  const isActiveCleaner = Boolean(
    user?.memberId && activeCleaning?.member?.id === user.memberId
  )
  const hasActiveFoodDetails = Boolean(
    activeFood?.mealInfo?.trim() &&
      activeFood?.items?.length > 0 &&
      activeFood.items.every((item) => item.itemName?.trim() && item.quantityOrPortion?.trim())
  )

  const updateCookingStatus = async (assignmentId, nextStatus, existingNotes = '') => {
    setActionBusy(true)
    setError('')
    try {
      await cookingApi.updateStatus(assignmentId, {
        status: nextStatus,
        notes: existingNotes || '',
      })
      await loadDashboard()
    } catch (err) {
      setError(formatApiError(err, 'Unable to update cooking status'))
    } finally {
      setActionBusy(false)
    }
  }

  const updateCleaningStatus = async (assignmentId, nextStatus, existingNotes = '') => {
    setActionBusy(true)
    setError('')
    try {
      await cleaningApi.updateStatus(assignmentId, {
        status: nextStatus,
        notes: existingNotes || '',
      })
      await loadDashboard()
    } catch (err) {
      setError(formatApiError(err, 'Unable to update cleaning status'))
    } finally {
      setActionBusy(false)
    }
  }

  const todayCookingPending =
    summary?.todayCooking?.status === 'PENDING' && summary?.todayCooking?.assignmentDate === summary?.today
      ? summary.todayCooking
      : null
  const todayCleaningPending =
    summary?.todayCleaning?.status === 'PENDING' && summary?.todayCleaning?.assignmentDate === summary?.today
      ? summary.todayCleaning
      : null
  const hasTodayPending = Boolean(todayCookingPending || todayCleaningPending)

  const openPostponeTodayModal = () => {
    setPostponeCook(Boolean(todayCookingPending))
    setPostponeClean(Boolean(todayCleaningPending))
    setPostponeReason('')
    setPostponeError('')
    setPostponeOpen(true)
  }

  const handlePostponeTodaySubmit = async (event) => {
    event.preventDefault()
    const doCook = Boolean(todayCookingPending && postponeCook)
    const doClean = Boolean(todayCleaningPending && postponeClean)
    if (!doCook && !doClean) {
      setPostponeError('Select at least one duty to postpone.')
      return
    }
    setPostponeError('')
    setPostponeBusy(true)
    setFeedback('')
    try {
      const payload = { reason: postponeReason.trim() || undefined }
      const done = []
      if (doCook) {
        await cookingApi.postpone(todayCookingPending.id, payload)
        done.push('Cooking')
      }
      if (doClean) {
        await cleaningApi.postpone(todayCleaningPending.id, payload)
        done.push('Cleaning')
      }
      setPostponeOpen(false)
      setFeedback(`Postponed today's ${done.join(' & ')} to tomorrow — following duties shifted forward by 1 day.`)
      await loadDashboard()
    } catch (err) {
      setPostponeError(formatApiError(err, 'Unable to postpone today’s duties'))
    } finally {
      setPostponeBusy(false)
    }
  }

  if (loading) {
    return <LoadingSpinner label="Loading hostel dashboard..." />
  }

  const totalRegistered = summary?.memberWorkload?.length ?? summary?.totalActiveMembers ?? 0
  const upcomingCount =
    (summary?.upcomingCooking?.length ?? 0) + (summary?.upcomingCleaning?.length ?? 0)

  // Member-specific personal metrics (strictly computed from backend /my endpoints)
  const pendingMyCooking = [...myCooking]
    .filter((a) => a.status === 'PENDING')
    .sort((a, b) => a.assignmentDate.localeCompare(b.assignmentDate))
  const pendingMyCleaning = [...myCleaning]
    .filter((a) => a.status === 'PENDING')
    .sort((a, b) => a.assignmentDate.localeCompare(b.assignmentDate))
  const nextMyCooking = pendingMyCooking[0] || null
  const nextMyCleaning = pendingMyCleaning[0] || null
  const completedMyCookingCount = myCooking.filter((a) => a.status === 'COMPLETED').length
  const completedMyCleaningCount = myCleaning.filter((a) => a.status === 'COMPLETED').length

  const kpiItems = isAdmin
    ? [
        {
          label: 'Registered members',
          value: totalRegistered,
          meta: `${summary?.totalActiveMembers ?? 0} active in rotation`,
          badge: <Badge tone="info">Roster</Badge>,
        },
        {
          label: showingTomorrow ? "Tomorrow's pending" : "Today's pending",
          value: summary?.pendingResponsibilitiesCount ?? 0,
          meta: `Due ${formatDisplayDate(activeDate)}`,
          badge: <Badge tone="warning">{showingTomorrow ? 'Tomorrow' : 'Daily'}</Badge>,
        },
        {
          label: showingTomorrow ? "Tomorrow's completed" : "Today's completed",
          value: summary?.completedResponsibilitiesCount ?? 0,
          meta:
            showingTomorrow && todayTotal > 0
              ? `Today finished (${summary.todayCompletedCount}/${todayTotal})`
              : `Done for ${formatDisplayDate(activeDate)}`,
          badge: <Badge tone="success">Done</Badge>,
        },
        {
          label: 'Upcoming 7-day shifts',
          value: upcomingCount,
          meta: `${summary?.upcomingCooking?.length ?? 0} cooking · ${summary?.upcomingCleaning?.length ?? 0} cleaning`,
          badge: <Badge tone="neutral">Schedule</Badge>,
        },
      ]
    : [
        {
          label: 'Next cooking duty',
          value: nextMyCooking ? formatDisplayDate(nextMyCooking.assignmentDate) : 'None',
          meta: nextMyCooking
            ? `${pendingMyCooking.length} pending cooking ${pendingMyCooking.length === 1 ? 'shift' : 'shifts'}`
            : 'No pending cooking duty',
          badge: <Badge tone="cooking">Cooking</Badge>,
        },
        {
          label: 'Next cleaning duty',
          value: nextMyCleaning ? formatDisplayDate(nextMyCleaning.assignmentDate) : 'None',
          meta: nextMyCleaning
            ? `${pendingMyCleaning.length} pending cleaning ${pendingMyCleaning.length === 1 ? 'shift' : 'shifts'}`
            : 'No pending cleaning duty',
          badge: <Badge tone="cleaning">Cleaning</Badge>,
        },
        {
          label: 'My completed tasks',
          value: completedMyCookingCount + completedMyCleaningCount,
          meta: `${completedMyCookingCount} cooking · ${completedMyCleaningCount} cleaning`,
          badge: <Badge tone="success">Done</Badge>,
        },
        {
          label: 'Unread alerts',
          value: unreadCount,
          meta: 'In-app duty reminders',
          badge: <Badge tone={unreadCount > 0 ? 'warning' : 'neutral'}>Inbox</Badge>,
        },
      ]

  const firstName = (user?.fullName || user?.username || 'Member').split(' ')[0]

  const unreadAlerts = recentAlerts.filter((n) => !n.read).slice(0, 2)
  const displayAlerts = unreadAlerts.length > 0 ? unreadAlerts : recentAlerts.slice(0, 2)
  const preparingCooks =
    activeCooking?.cooks?.length > 0
      ? activeCooking.cooks
      : (activeFood?.assignedCooks || []).map((member, idx) => ({
          slotOrder: idx + 1,
          member,
        }))

  return (
    <>
      <div className="mobile-only stack-md">
        <div className="mobile-hero-greeting">
          <div className="duty-person-main">
            <Link to="/profile" className="mobile-greeting-avatar-wrap" aria-label="Open profile">
              <MemberAvatar
                name={user?.fullName || user?.username}
                src={user?.profilePhoto}
                tone={isAdmin ? 'cooking' : 'cleaning'}
                size={44}
              />
            </Link>
            <div style={{ minWidth: 0 }}>
              <div className="mobile-hero-actions">
                <span style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                  Hello, {firstName}
                </span>
                <Badge tone={isAdmin ? 'cooking' : 'info'}>
                  {isAdmin ? 'Admin' : 'Member'}
                </Badge>
              </div>
              <div className="mobile-feed-meta">
                {showingTomorrow
                  ? `Tomorrow · ${formatDisplayDate(activeDate)}`
                  : formatDisplayDate(summary?.today)}
              </div>
            </div>
          </div>
          <div className="mobile-hero-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMealModalOpen(true)}
            >
              <Icon name="dish" size={14} />
              <span>View meal</span>
            </Button>
            {openNotifications ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={openNotifications}
                aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              >
                <Icon name="bell" size={14} />
                <span>{unreadCount > 0 ? unreadCount : 'Inbox'}</span>
              </Button>
            ) : (
              <Link
                to="/notifications"
                className="btn btn-secondary btn-sm"
                aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              >
                <Icon name="bell" size={14} />
                <span>{unreadCount > 0 ? unreadCount : 'Inbox'}</span>
              </Link>
            )}
          </div>
        </div>

        <StoryStrip />

        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>
        <Alert tone="success" onDismiss={() => setFeedback('')}>
          {feedback}
        </Alert>

        {canManageFinance && (
          <Button
            variant="secondary"
            onClick={openPostponeTodayModal}
            disabled={!hasTodayPending}
            title={!hasTodayPending ? 'No pending duty scheduled for today' : 'Postpone today’s cooking and/or cleaning to tomorrow'}
            style={{ width: '100%' }}
          >
            <Icon name="calendar" size={16} />
            <span>
              {hasTodayPending
                ? "Postpone Today's Duties (Cooking & Cleaning)"
                : 'Postpone Today (No pending duty today)'}
            </span>
          </Button>
        )}

        {isAdmin && pendingSignupCount > 0 && (
          <Alert tone="info">
            <span>
              {pendingSignupCount} pending sign-up request{pendingSignupCount > 1 ? 's' : ''} from the login page.{' '}
              <Link to="/members" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                Review in Members
              </Link>
            </span>
          </Alert>
        )}

        {showingTomorrow && (
          <Alert tone="info">
            {todayTotal > 0
              ? `Today (${formatDisplayDate(summary?.today)}) complete. Showing tomorrow (${formatDisplayDate(activeDate)}).`
              : `No duties today. Showing tomorrow (${formatDisplayDate(activeDate)}).`}
          </Alert>
        )}

        <div className="mobile-kpi-grid">
          {kpiItems.map((item) => (
            <div key={item.label} className="mobile-kpi-tile">
              <div className="mobile-kpi-top">
                <span className="mobile-kpi-label">{item.label}</span>
                {item.badge}
              </div>
              <div className="mobile-kpi-value">{item.value}</div>
              {item.meta && <div className="mobile-kpi-meta">{item.meta}</div>}
            </div>
          ))}
        </div>

        {isMember && (pendingMyCooking.length > 0 || pendingMyCleaning.length > 0) && (
          <div className="mobile-feed-card mobile-feed-card-today">
            <div className="mobile-feed-head">
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Your Next Duty</div>
                <div className="mobile-feed-meta">Upcoming personal assignments</div>
              </div>
              <Badge tone="warning">
                {pendingMyCooking.length + pendingMyCleaning.length} pending
              </Badge>
            </div>
            <div className="stack-sm" style={{ marginTop: '0.65rem' }}>
              {nextMyCooking && (
                <div className="duty-person-row">
                  <div className="duty-person-main">
                    <MemberAvatar name={user?.fullName} src={user?.profilePhoto} tone="cooking" size={30} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                        Cooking · {formatDisplayDate(nextMyCooking.assignmentDate)}
                      </div>
                      <div className="mobile-feed-meta">
                        With{' '}
                        {nextMyCooking.cooks
                          .filter((s) => s.member?.id !== user?.memberId)
                          .map((s) => s.member?.fullName)
                          .join(', ') || 'assigned partner'}
                      </div>
                    </div>
                  </div>
                  {(() => {
                    const lockHint = !isAdmin ? memberDateLockReason(nextMyCooking.assignmentDate) : ''
                    if (lockHint) {
                      return <span className="mobile-feed-meta">{lockHint}</span>
                    }
                    return isAdmin || completeFoodDates.has(nextMyCooking.assignmentDate) ? (
                      <Button
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => updateCookingStatus(nextMyCooking.id, 'COMPLETED', nextMyCooking.notes)}
                      >
                        Done
                      </Button>
                    ) : (
                      <Link to={`/food?date=${nextMyCooking.assignmentDate}`} className="btn btn-primary btn-sm">
                        Fill Food
                      </Link>
                    )
                  })()}
                </div>
              )}
              {nextMyCleaning && (
                <div className="duty-person-row">
                  <div className="duty-person-main">
                    <MemberAvatar name={user?.fullName} src={user?.profilePhoto} tone="cleaning" size={30} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                        Cleaning · {formatDisplayDate(nextMyCleaning.assignmentDate)}
                      </div>
                      <div className="mobile-feed-meta">Kitchen cleaning shift</div>
                    </div>
                  </div>
                  {(() => {
                    const lockHint = !isAdmin ? memberDateLockReason(nextMyCleaning.assignmentDate) : ''
                    if (lockHint) {
                      return <span className="mobile-feed-meta">{lockHint}</span>
                    }
                    return (
                      <Button
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => updateCleaningStatus(nextMyCleaning.id, 'COMPLETED', nextMyCleaning.notes)}
                      >
                        Done
                      </Button>
                    )
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mobile-feed-card mobile-feed-card-today">
          <div className="mobile-feed-head">
            <div className="row-wrap" style={{ gap: '0.45rem' }}>
              <Icon name="chef" size={18} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                  {dayLabel} Cooking Team
                </div>
                <div className="mobile-feed-meta">{formatDisplayDate(activeDate)}</div>
              </div>
            </div>
            {activeCooking && assignmentStatusBadge(activeCooking.status)}
          </div>
          {activeCooking ? (
            <>
              <div className="stack-sm" style={{ marginTop: '0.75rem' }}>
                {activeCooking.cooks.map((slot) => (
                  <div key={slot.slotOrder} className="duty-person-row">
                    <div className="duty-person-main">
                      <MemberAvatar name={slot.member?.fullName} src={slot.member?.profilePhoto} tone="cooking" size={32} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {slot.member?.fullName}
                        </div>
                        <div className="mono mobile-feed-meta">
                          {slot.member?.memberCode} · {slot.member?.phoneNumber}
                        </div>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: '0.35rem' }}>
                      {isAdmin && buildWhatsAppUrl(slot.member?.phoneNumber, 'cooking') && (
                        <a
                          href={buildWhatsAppUrl(slot.member?.phoneNumber, 'cooking')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          aria-label={`Send WhatsApp reminder to ${slot.member?.fullName}`}
                        >
                          WhatsApp
                        </a>
                      )}
                      <Badge tone="cooking">#{slot.slotOrder}</Badge>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mobile-feed-actions">
                {(isAdmin || (isActiveCook && activeCooking.status !== 'COMPLETED')) &&
                  (!isAdmin && memberDateLockReason(activeCooking.assignmentDate) ? (
                    <span className="mobile-feed-meta">
                      {memberDateLockReason(activeCooking.assignmentDate)}
                    </span>
                  ) : isAdmin || hasActiveFoodDetails ? (
                    <Button
                      variant={activeCooking.status === 'COMPLETED' ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={actionBusy}
                      onClick={() =>
                        updateCookingStatus(
                          activeCooking.id,
                          activeCooking.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED',
                          activeCooking.notes
                        )
                      }
                    >
                      {activeCooking.status === 'COMPLETED' ? 'Reopen as Pending' : 'Mark Cooking Completed'}
                    </Button>
                  ) : (
                    <Link to={`/food?date=${activeDate}`} className="btn btn-primary btn-sm">
                      Fill Daily Food First
                    </Link>
                  ))}
                <Link to="/cooking" className="btn btn-ghost btn-sm">
                  Full schedule
                </Link>
              </div>
            </>
          ) : (
            <EmptyState
              illustration="cooking-pot"
              title={`No cooking duty for ${showingTomorrow ? 'tomorrow' : 'today'}`}
              description={isAdmin ? 'Open Cooking Schedule to generate rotations.' : 'Waiting for admin schedule.'}
            />
          )}
        </div>

        <div className="mobile-feed-card mobile-feed-card-cleaning-today">
          <div className="mobile-feed-head">
            <div className="row-wrap" style={{ gap: '0.45rem' }}>
              <Icon name="cleaning" size={18} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                  {dayLabel} Kitchen Cleaner
                </div>
                <div className="mobile-feed-meta">{formatDisplayDate(activeDate)}</div>
              </div>
            </div>
            {activeCleaning && assignmentStatusBadge(activeCleaning.status)}
          </div>
          {activeCleaning ? (
            <>
              <div className="duty-person-row" style={{ marginTop: '0.75rem' }}>
                <div className="duty-person-main">
                  <MemberAvatar name={activeCleaning.member?.fullName} src={activeCleaning.member?.profilePhoto} tone="cleaning" size={32} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                      {activeCleaning.member?.fullName}
                    </div>
                    <div className="mono mobile-feed-meta">
                      {activeCleaning.member?.memberCode} · {activeCleaning.member?.phoneNumber}
                    </div>
                  </div>
                </div>
                <div className="row-wrap" style={{ gap: '0.35rem' }}>
                  {isAdmin && buildWhatsAppUrl(activeCleaning.member?.phoneNumber, 'cleaning') && (
                    <a
                      href={buildWhatsAppUrl(activeCleaning.member?.phoneNumber, 'cleaning')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Send WhatsApp reminder to ${activeCleaning.member?.fullName}`}
                    >
                      WhatsApp
                    </a>
                  )}
                  {activeCleaning.replacementSummary && <Badge tone="info">Reassigned</Badge>}
                  <Badge tone="cleaning">Cleaner</Badge>
                </div>
              </div>
              {activeCleaning.replacementSummary && (
                <div className="mobile-feed-meta" style={{ marginTop: '0.5rem', color: 'var(--color-text-secondary)', fontWeight: 500 }}>
                  {activeCleaning.replacementSummary}
                </div>
              )}
              <div className="mobile-feed-actions">
                {(isAdmin || (isActiveCleaner && activeCleaning.status !== 'COMPLETED')) &&
                  (!isAdmin && memberDateLockReason(activeCleaning.assignmentDate) ? (
                    <span className="mobile-feed-meta">
                      {memberDateLockReason(activeCleaning.assignmentDate)}
                    </span>
                  ) : (
                    <Button
                      variant={activeCleaning.status === 'COMPLETED' ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={actionBusy}
                      onClick={() =>
                        updateCleaningStatus(
                          activeCleaning.id,
                          activeCleaning.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED',
                          activeCleaning.notes
                        )
                      }
                    >
                      {activeCleaning.status === 'COMPLETED' ? 'Reopen as Pending' : 'Mark Cleaning Completed'}
                    </Button>
                  ))}
                <Link to="/cleaning" className="btn btn-ghost btn-sm">
                  Full schedule
                </Link>
              </div>
            </>
          ) : (
            <EmptyState
              illustration="clean-kitchen"
              title={`No cleaning duty for ${showingTomorrow ? 'tomorrow' : 'today'}`}
              description={isAdmin ? 'Open Cleaning Schedule to generate rotations.' : 'Waiting for admin schedule.'}
            />
          )}
        </div>

        <div className="mobile-feed-card">
          <div className="mobile-feed-head">
            <div className="row-wrap" style={{ gap: '0.45rem' }}>
              <Icon name="dish" size={18} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                  {dayLabel} Night Meal
                </div>
                <div className="mobile-feed-meta">
                  {activeFood?.mealInfo || 'No meal summary logged yet'}
                </div>
              </div>
            </div>
            <div className="mobile-hero-actions">
              <Button variant="secondary" size="sm" onClick={() => setMealModalOpen(true)}>
                View
              </Button>
              {(isAdmin || isActiveCook) && (
                <Link to={`/food?date=${activeDate || ''}`} className="btn btn-ghost btn-sm">
                  Edit
                </Link>
              )}
            </div>
          </div>
          {activeFood?.items?.length > 0 && (
            <div className="stack-sm" style={{ marginTop: '0.65rem' }}>
              {activeFood.items.slice(0, 4).map((item) => (
                <div key={item.id || item.itemName} className="duty-person-row">
                  <span style={{ fontWeight: 500, fontSize: 'var(--text-sm)' }}>{item.itemName}</span>
                  <span className="mobile-feed-meta">{item.quantityOrPortion || 'Logged'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {displayAlerts.length > 0 && (
          <div className="mobile-feed-card">
            <div className="mobile-feed-head">
              <div className="row-wrap" style={{ gap: '0.45rem' }}>
                <Icon name="bell" size={18} />
                <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>Recent Alerts</div>
              </div>
              {openNotifications ? (
                <Button variant="ghost" size="sm" onClick={openNotifications}>
                  View all
                </Button>
              ) : (
                <Link to="/notifications" className="btn btn-ghost btn-sm">
                  View all
                </Link>
              )}
            </div>
            <div className="stack-sm" style={{ marginTop: '0.65rem' }}>
              {displayAlerts.map((alert) => (
                <div key={alert.id} className="duty-person-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{alert.title}</div>
                    <div className="mobile-feed-meta">{alert.message}</div>
                  </div>
                  {!alert.read && <Badge tone="warning">New</Badge>}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mobile-feed-card">
          <div className="mobile-feed-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0, flex: '1 1 180px' }}>
              <Icon name="calendar" size={18} style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>Upcoming Shifts</div>
                <div className="mobile-feed-meta">Next scheduled kitchen duties</div>
              </div>
            </div>
            <Link to="/cooking" className="btn btn-ghost btn-sm">
              See more
            </Link>
          </div>
          {(summary?.upcomingCooking?.length > 0 || summary?.upcomingCleaning?.length > 0) ? (
            <div className="stack-sm" style={{ marginTop: '0.65rem' }}>
              {(summary?.upcomingCooking || []).slice(0, 2).map((row) => (
                <div key={`cook-${row.id}`} className="duty-person-row">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                      {formatDisplayDate(row.assignmentDate)}
                    </div>
                    <div className="mobile-feed-meta">
                      Cooks: {row.cooks.map((s) => s.member?.fullName).join(' & ')}
                    </div>
                  </div>
                  <Badge tone="cooking">Cooking</Badge>
                </div>
              ))}
              {(summary?.upcomingCleaning || []).slice(0, 2).map((row) => (
                <div key={`clean-${row.id}`} className="duty-person-row">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                      {formatDisplayDate(row.assignmentDate)}
                    </div>
                    <div className="mobile-feed-meta">
                      Cleaner: {row.member?.fullName || '—'}
                    </div>
                  </div>
                  <Badge tone="cleaning">Cleaning</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="mobile-feed-meta" style={{ marginTop: '0.65rem' }}>
              No upcoming shifts queued yet.
            </p>
          )}
        </div>
      </div>

      <div className="desktop-only stack-lg">
        <div className="page-header">
        <div>
          <h1 className="page-title">
            {isAdmin ? 'Admin Kitchen Overview' : 'My Anbin Illam Hub'}
          </h1>
          <p className="page-subtitle">
            {showingTomorrow
              ? `Showing tomorrow (${formatDisplayDate(activeDate)}) · Today (${formatDisplayDate(summary?.today)}) is complete`
              : `Daily schedule and meal log for ${formatDisplayDate(summary?.today)}`}
          </p>
        </div>
        <div className="row-wrap">
          <Button variant="secondary" onClick={() => setMealModalOpen(true)}>
            <Icon name="dish" size={16} />
            <span>{showingTomorrow ? "View tomorrow's meal" : "View today's meal"}</span>
          </Button>
          {canManageFinance && (
            <Button
              variant="secondary"
              onClick={openPostponeTodayModal}
              disabled={!hasTodayPending}
              title={!hasTodayPending ? 'No pending duty scheduled for today' : 'Postpone today’s cooking and/or cleaning to tomorrow'}
            >
              <Icon name="calendar" size={16} />
              <span>Postpone Today</span>
            </Button>
          )}
          {isAdmin && (
            <Link to="/cooking" className="btn btn-primary">
              Manage cooking schedule
            </Link>
          )}
        </div>
      </div>

      <StoryStrip />

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {isAdmin && pendingSignupCount > 0 && (
        <Alert tone="info">
          <span>
            {pendingSignupCount} pending sign-up request{pendingSignupCount > 1 ? 's' : ''} from the login page.{' '}
            <Link to="/members" style={{ fontWeight: 700, textDecoration: 'underline' }}>
              Review in Members
            </Link>
          </span>
        </Alert>
      )}

      {showingTomorrow && (
        <Alert tone="info">
          {todayTotal > 0
            ? `All ${summary.todayCompletedCount} duties for today (${formatDisplayDate(summary?.today)}) are completed. Showing tomorrow's duties (${formatDisplayDate(activeDate)}).`
            : `No duties scheduled for today (${formatDisplayDate(summary?.today)}). Showing tomorrow's duties (${formatDisplayDate(activeDate)}).`}
        </Alert>
      )}

      <KpiStrip items={kpiItems} />

      {isMember && (
        <div className="grid-two-col">
          <Card
            title="My Cooking Assignments"
            subtitle={`${myCooking.length} total · ${pendingMyCooking.length} pending`}
            icon="cooking"
            actions={
              <Link to="/cooking" className="btn btn-ghost btn-sm">
                View all
              </Link>
            }
          >
            {myCooking.length > 0 ? (
              <div className="stack-sm">
                {myCooking.slice(0, 4).map((assignment) => {
                  const partnerSlots = assignment.cooks.filter((s) => s.member?.id !== user?.memberId)
                  const partners = partnerSlots.map((s) => s.member?.fullName).join(', ')
                  const partnerPhoto = partnerSlots.length > 0
                    ? partnerSlots[0]?.member?.profilePhoto
                    : user?.profilePhoto
                  return (
                    <div key={assignment.id} className="duty-person-row">
                      <div className="duty-person-main">
                        <MemberAvatar
                          name={partners || user?.fullName}
                          src={partnerPhoto}
                          tone="cooking"
                          size={34}
                        />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                            {formatDisplayDate(assignment.assignmentDate)}
                          </div>
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            {partners ? `With ${partners}` : 'Cooking duty'}
                          </div>
                        </div>
                      </div>
                      <div className="row-wrap" style={{ gap: '0.5rem' }}>
                        {assignmentStatusBadge(assignment.status)}
                        {assignment.status === 'PENDING' &&
                          (!isAdmin && memberDateLockReason(assignment.assignmentDate) ? (
                            <span className="mobile-feed-meta">
                              {memberDateLockReason(assignment.assignmentDate)}
                            </span>
                          ) : isAdmin || completeFoodDates.has(assignment.assignmentDate) ? (
                            <Button
                              size="sm"
                              disabled={actionBusy}
                              onClick={() => updateCookingStatus(assignment.id, 'COMPLETED', assignment.notes)}
                            >
                              Mark Completed
                            </Button>
                          ) : (
                            <Link to={`/food?date=${assignment.assignmentDate}`} className="btn btn-primary btn-sm">
                              Fill Daily Food
                            </Link>
                          ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState
                illustration="cooking-pot"
                title="No personal cooking shifts yet"
                description="Your assigned cooking nights will appear here."
              />
            )}
          </Card>

          <Card
            title="My Cleaning Assignments"
            subtitle={`${myCleaning.length} total · ${pendingMyCleaning.length} pending`}
            icon="cleaning"
            actions={
              <Link to="/cleaning" className="btn btn-ghost btn-sm">
                View all
              </Link>
            }
          >
            {myCleaning.length > 0 ? (
              <div className="stack-sm">
                {myCleaning.slice(0, 4).map((assignment) => (
                  <div key={assignment.id} className="duty-person-row">
                    <div className="duty-person-main">
                      <MemberAvatar name={user?.fullName} src={user?.profilePhoto} tone="cleaning" size={34} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {formatDisplayDate(assignment.assignmentDate)}
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                          Kitchen cleaning duty
                        </div>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: '0.5rem' }}>
                      {assignmentStatusBadge(assignment.status)}
                      {assignment.status === 'PENDING' &&
                        (!isAdmin && memberDateLockReason(assignment.assignmentDate) ? (
                          <span className="mobile-feed-meta">
                            {memberDateLockReason(assignment.assignmentDate)}
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            disabled={actionBusy}
                            onClick={() => updateCleaningStatus(assignment.id, 'COMPLETED', assignment.notes)}
                          >
                            Mark Completed
                          </Button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                illustration="clean-kitchen"
                title="No personal cleaning shifts yet"
                description="Your assigned kitchen cleaning duties will appear here."
              />
            )}
          </Card>
        </div>
      )}

      <div className="grid-two-col">
        <Card
          title={`${dayLabel} Cooking Team`}
          subtitle={formatDisplayDate(activeDate)}
          icon="chef"
          actions={
            activeCooking && (
              <div className="row-wrap">
                <Badge tone="cooking">Cooking</Badge>
                {assignmentStatusBadge(activeCooking.status)}
              </div>
            )
          }
        >
          {activeCooking ? (
            <div className="stack-md">
              <div className="stack-sm">
                {activeCooking.cooks.map((slot) => (
                  <div key={slot.slotOrder} className="duty-person-row">
                    <div className="duty-person-main">
                      <MemberAvatar name={slot.member?.fullName} src={slot.member?.profilePhoto} tone="cooking" size={34} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{slot.member?.fullName}</div>
                        <div className="mono" style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
                          {slot.member?.memberCode} · {slot.member?.phoneNumber}
                        </div>
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: '0.45rem' }}>
                      {isAdmin && buildWhatsAppUrl(slot.member?.phoneNumber, 'cooking') && (
                        <a
                          href={buildWhatsAppUrl(slot.member?.phoneNumber, 'cooking')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          aria-label={`Send WhatsApp reminder to ${slot.member?.fullName}`}
                        >
                          WhatsApp
                        </a>
                      )}
                      <Badge tone="neutral">Cook {slot.slotOrder}</Badge>
                    </div>
                  </div>
                ))}
              </div>
              {activeCooking.notes && (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                  Note: {activeCooking.notes}
                </p>
              )}
              {(isAdmin || (isActiveCook && activeCooking.status !== 'COMPLETED')) && (
                <div className="stack-sm" style={{ gap: '0.4rem' }}>
                  {!isAdmin && memberDateLockReason(activeCooking.assignmentDate) ? (
                    <p className="field-hint">
                      {memberDateLockReason(activeCooking.assignmentDate)}
                    </p>
                  ) : isAdmin || hasActiveFoodDetails ? (
                    <div>
                      <Button
                        variant={activeCooking.status === 'COMPLETED' ? 'secondary' : 'primary'}
                        size="sm"
                        disabled={actionBusy}
                        onClick={() =>
                          updateCookingStatus(
                            activeCooking.id,
                            activeCooking.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED',
                            activeCooking.notes
                          )
                        }
                      >
                        {activeCooking.status === 'COMPLETED' ? 'Reopen as Pending' : 'Mark Cooking Completed'}
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <Link to={`/food?date=${activeDate}`} className="btn btn-primary btn-sm">
                          Fill Daily Food First
                        </Link>
                      </div>
                      <p className="field-hint">
                        Assigned cooks must save Daily Food details for this date before marking cooking completed.
                      </p>
                    </>
                  )}
                </div>
              )}
              {!isAdmin && isActiveCook && activeCooking.status === 'COMPLETED' && (
                <p className="field-hint">
                  Completed. Only an admin can reverse a completed duty.
                </p>
              )}
            </div>
          ) : (
            <EmptyState
              illustration="cooking-pot"
              title={`No cooking assignment for ${showingTomorrow ? 'tomorrow' : 'today'}`}
              description={isAdmin ? 'Assign cooking duties manually from the Cooking Schedule page.' : 'Waiting for admin schedule.'}
            />
          )}
        </Card>

        <Card
          title={`${dayLabel} Kitchen Cleaner`}
          subtitle={formatDisplayDate(activeDate)}
          icon="cleaning"
          actions={
            activeCleaning && (
              <div className="row-wrap">
                <Badge tone="cleaning">Cleaning</Badge>
                {assignmentStatusBadge(activeCleaning.status)}
              </div>
            )
          }
        >
          {activeCleaning ? (
            <div className="stack-md">
              <div className="duty-person-row">
                <div className="duty-person-main">
                  <MemberAvatar name={activeCleaning.member?.fullName} src={activeCleaning.member?.profilePhoto} tone="cleaning" size={34} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{activeCleaning.member?.fullName}</div>
                    <div className="mono" style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
                      {activeCleaning.member?.memberCode} · {activeCleaning.member?.phoneNumber}
                    </div>
                  </div>
                </div>
                <div className="row-wrap" style={{ gap: '0.35rem' }}>
                  {isAdmin && buildWhatsAppUrl(activeCleaning.member?.phoneNumber, 'cleaning') && (
                    <a
                      href={buildWhatsAppUrl(activeCleaning.member?.phoneNumber, 'cleaning')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Send WhatsApp reminder to ${activeCleaning.member?.fullName}`}
                    >
                      WhatsApp
                    </a>
                  )}
                  {activeCleaning.replacementSummary && <Badge tone="info">Reassigned</Badge>}
                  <Badge tone="cleaning">Cleaner</Badge>
                </div>
              </div>
              {activeCleaning.replacementSummary && (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', fontWeight: 500 }}>
                  {activeCleaning.replacementSummary}
                </p>
              )}
              {activeCleaning.notes &&
                !activeCleaning.notes.startsWith('Replaced ') &&
                !activeCleaning.notes.startsWith('Swapped with ') && (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                  Note: {activeCleaning.notes}
                </p>
              )}
              {(isAdmin || (isActiveCleaner && activeCleaning.status !== 'COMPLETED')) &&
                (!isAdmin && memberDateLockReason(activeCleaning.assignmentDate) ? (
                  <p className="field-hint">
                    {memberDateLockReason(activeCleaning.assignmentDate)}
                  </p>
                ) : (
                  <div>
                    <Button
                      variant={activeCleaning.status === 'COMPLETED' ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={actionBusy}
                      onClick={() =>
                        updateCleaningStatus(
                          activeCleaning.id,
                          activeCleaning.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED',
                          activeCleaning.notes
                        )
                      }
                    >
                      {activeCleaning.status === 'COMPLETED' ? 'Reopen as Pending' : 'Mark Cleaning Completed'}
                    </Button>
                  </div>
                ))}
              {!isAdmin && isActiveCleaner && activeCleaning.status === 'COMPLETED' && (
                <p className="field-hint">
                  Completed. Only an admin can reverse a completed duty.
                </p>
              )}
            </div>
          ) : (
            <EmptyState
              illustration="clean-kitchen"
              title={`No cleaning assignment for ${showingTomorrow ? 'tomorrow' : 'today'}`}
              description={isAdmin ? 'Generate a cleaning schedule to assign a cleaner.' : 'Waiting for admin schedule.'}
            />
          )}
        </Card>
      </div>

      <Card
        title={`${dayLabel} Planned Night Meal`}
        subtitle={activeFood?.mealInfo || 'No meal summary recorded yet'}
        icon="dish"
        actions={
          (isAdmin || isActiveCook) && (
            <Link to={`/food?date=${activeDate || ''}`} className="btn btn-secondary btn-sm">
              {showingTomorrow ? "Update tomorrow's food" : "Update today's food"}
            </Link>
          )
        }
      >
        {activeFood?.items?.length > 0 ? (
          <div className="stack-sm">
            {activeFood.notes && (
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
                {activeFood.notes}
              </p>
            )}
            <DataTable
              rowKey={(item) => item.id || item.itemName}
              rows={activeFood.items}
              columns={[
                { key: 'itemName', header: 'Dish / Item' },
                { key: 'quantityOrPortion', header: 'Quantity / Portion', render: (r) => r.quantityOrPortion || '—' },
                { key: 'notes', header: 'Notes', render: (r) => r.notes || '—' },
              ]}
            />
          </div>
        ) : (
          <EmptyState
            illustration="empty-plate"
            title={`No food items entered for ${showingTomorrow ? 'tomorrow' : 'today'}`}
            description="Assigned cooks or admin can log the evening menu and quantities."
          />
        )}
      </Card>

      <div className="grid-two-col">
        <Card
          title="Upcoming Cooking"
          subtitle="Scheduled after the active duty date"
          icon="cooking"
          actions={
            <Link to="/cooking" className="btn btn-ghost btn-sm">
              View all
            </Link>
          }
          noPadding
        >
          <DataTable
            rowKey={(r) => r.id}
            rows={summary?.upcomingCooking || []}
            emptyIllustration="cooking-pot"
            emptyTitle="No further upcoming cooking schedule"
            columns={[
              {
                key: 'assignmentDate',
                header: 'Date',
                render: (r) => formatDisplayDate(r.assignmentDate),
              },
              {
                key: 'cooks',
                header: 'Assigned Cooks',
                render: (r) => r.cooks.map((s) => s.member?.fullName).join(' & '),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => assignmentStatusBadge(r.status),
              },
            ]}
          />
        </Card>

        <Card
          title="Upcoming Cleaning"
          subtitle="Scheduled after the active duty date"
          icon="cleaning"
          actions={
            <Link to="/cleaning" className="btn btn-ghost btn-sm">
              View all
            </Link>
          }
          noPadding
        >
          <DataTable
            rowKey={(r) => r.id}
            rows={summary?.upcomingCleaning || []}
            emptyIllustration="clean-kitchen"
            emptyTitle="No further upcoming cleaning schedule"
            columns={[
              {
                key: 'assignmentDate',
                header: 'Date',
                render: (r) => formatDisplayDate(r.assignmentDate),
              },
              {
                key: 'member',
                header: 'Assigned Cleaner',
                render: (r) => r.member?.fullName || '—',
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => assignmentStatusBadge(r.status),
              },
            ]}
          />
        </Card>
      </div>

      {isAdmin && (
        <Card
          title="Member Activity Overview"
          subtitle="Cumulative cooking and cleaning assignments across all registered members"
          icon="members"
          noPadding
        >
          <DataTable
            rowKey={(r) => r.memberId}
            rows={summary?.memberWorkload || []}
            emptyIllustration="roster"
            emptyTitle="No members registered yet"
            columns={[
              {
                key: 'fullName',
                header: 'Member',
                render: (r) => (
                  <div className="duty-person-main">
                    <MemberAvatar name={r.fullName} src={r.profilePhoto} size={28} />
                    <div>
                      <div style={{ fontWeight: 500 }}>{r.fullName}</div>
                      <div className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                        {r.memberCode}
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <Badge tone={r.status === 'ACTIVE' ? 'success' : 'neutral'}>{r.status}</Badge>
                ),
              },
              {
                key: 'cookingCount',
                header: 'Cooking',
                align: 'right',
                render: (r) => <span className="tabular-nums">{r.cookingCount}</span>,
              },
              {
                key: 'cleaningCount',
                header: 'Cleaning',
                align: 'right',
                render: (r) => <span className="tabular-nums">{r.cleaningCount}</span>,
              },
              {
                key: 'totalResponsibilities',
                header: 'Total',
                align: 'right',
                render: (r) => <strong className="tabular-nums">{r.totalResponsibilities}</strong>,
              },
              {
                key: 'completedResponsibilities',
                header: 'Completed',
                align: 'right',
                render: (r) => <span className="tabular-nums">{r.completedResponsibilities}</span>,
              },
              {
                key: 'pendingResponsibilities',
                header: 'Pending',
                align: 'right',
                render: (r) => <span className="tabular-nums">{r.pendingResponsibilities}</span>,
              },
            ]}
          />
        </Card>
      )}
      </div>

      <Modal
        open={mealModalOpen}
        title={`${dayLabel} Night Meal · ${formatDisplayDate(activeDate)}`}
        onClose={() => setMealModalOpen(false)}
        footer={
          <>
            <Link
              to={`/food?date=${activeDate || ''}`}
              className="btn btn-ghost"
              onClick={() => setMealModalOpen(false)}
            >
              {isAdmin || isActiveCook ? 'Update Food Log' : 'Open Daily Food'}
            </Link>
            <Button onClick={() => setMealModalOpen(false)}>Close</Button>
          </>
        }
      >
        <div className="stack-md">
          <div className="stack-sm">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                Registered Meal
              </span>
              <Badge tone="cooking">{formatDisplayDate(activeDate)}</Badge>
            </div>
            <div className="manual-day-card">
              <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                {activeFood?.mealInfo || 'No meal summary registered for this day yet'}
              </div>
              {activeFood?.notes && (
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                  {activeFood.notes}
                </div>
              )}
              {activeFood?.items?.length > 0 ? (
                <div className="stack-sm" style={{ marginTop: '0.25rem' }}>
                  {activeFood.items.map((item) => (
                    <div key={item.id || item.itemName} className="duty-person-row">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {item.itemName}
                        </div>
                        {item.notes && (
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            {item.notes}
                          </div>
                        )}
                      </div>
                      <Badge tone="neutral">{item.quantityOrPortion || 'Logged'}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  No dishes registered yet for this day.
                </div>
              )}
            </div>
          </div>

          <div className="stack-sm">
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                Preparing Cooks
              </span>
              {activeCooking && assignmentStatusBadge(activeCooking.status)}
            </div>
            {preparingCooks.length > 0 ? (
              <div className="stack-sm">
                {preparingCooks.map((slot) => (
                  <div key={slot.slotOrder} className="duty-person-row">
                    <div className="duty-person-main">
                      <MemberAvatar
                        name={slot.member?.fullName}
                        src={slot.member?.profilePhoto}
                        tone="cooking"
                        size={32}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                          {slot.member?.fullName}
                        </div>
                        <div
                          className="mono"
                          style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}
                        >
                          {slot.member?.memberCode}
                          {slot.member?.phoneNumber ? ` · ${slot.member.phoneNumber}` : ''}
                        </div>
                      </div>
                    </div>
                    <Badge tone="cooking">Cook #{slot.slotOrder}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="manual-day-card">
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  No cooks assigned for this day yet.
                </span>
              </div>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={postponeOpen}
        title={`Postpone Today's Duties (${summary?.today || ''})`}
        onClose={() => setPostponeOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPostponeOpen(false)} disabled={postponeBusy}>
              Cancel
            </Button>
            <Button type="submit" form="postpone-both-form" disabled={postponeBusy}>
              {postponeBusy ? 'Postponing...' : 'Postpone to Tomorrow'}
            </Button>
          </>
        }
      >
        <form id="postpone-both-form" className="stack-md" onSubmit={handlePostponeTodaySubmit}>
          <Alert tone="error">{postponeError}</Alert>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Moves selected duties for <strong>{formatDisplayDate(summary?.today)}</strong> to tomorrow and shifts
            all following pending duties forward by 1 day in the exact same order.
          </p>
          <div className="stack-sm">
            {todayCookingPending && (
              <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={postponeCook}
                  onChange={(e) => setPostponeCook(e.target.checked)}
                  disabled={postponeBusy}
                />
                <span>
                  <strong>Cooking:</strong>{' '}
                  {todayCookingPending.cooks.map((s) => s.member?.fullName).join(' & ')}
                </span>
              </label>
            )}
            {todayCleaningPending && (
              <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={postponeClean}
                  onChange={(e) => setPostponeClean(e.target.checked)}
                  disabled={postponeBusy}
                />
                <span>
                  <strong>Cleaning:</strong> {todayCleaningPending.member?.fullName}
                </span>
              </label>
            )}
          </div>
          <InputField
            label="Reason (Optional)"
            name="postponeBothReason"
            value={postponeReason}
            onChange={(e) => setPostponeReason(e.target.value)}
            placeholder="e.g., Outside food / Hostel event"
            hint="Recorded in audit history and sent in member notifications."
            maxLength={250}
          />
        </form>
      </Modal>
    </>
  )
}
