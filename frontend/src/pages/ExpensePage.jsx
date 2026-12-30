import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert } from '../components/Alert'
import { MemberAvatar } from '../components/Avatar'
import { Badge } from '../components/Badge'
import { BillAnalyticsAndQueue } from '../components/BillAnalyticsAndQueue'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { InputField, SelectField, TextareaField } from '../components/FormFields'
import { Icon } from '../components/Icons'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { RowActionsMenu } from '../components/RowActionsMenu'
import { KpiStrip } from '../components/StatCard'
import { DataTable } from '../components/Table'
import { useAuth } from '../hooks/useAuth'
import { expensesApi } from '../services/api'
import { formatDmyDate, formatInr } from '../utils/billingHelpers'
import { formatDisplayDate, todayIsoDate } from '../utils/date'

function currentYearMonth() {
  return todayIsoDate().slice(0, 7)
}

function formatMonthLabel(month) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return month || ''
  const [year, m] = month.split('-').map(Number)
  return new Date(year, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  })
}

function defaultDateForMonth(month) {
  const today = todayIsoDate()
  return today.startsWith(month) ? today : `${month}-01`
}

export function ExpensePage() {
  const { isAdmin: isTrueAdmin, canManageFinance: isAdmin } = useAuth()
  const [month, setMonth] = useState(currentYearMonth)
  const [summary, setSummary] = useState(null)
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [viewMode, setViewMode] = useState('monthly')
  const [selectedWeek, setSelectedWeek] = useState(null)
  const [exportTrigger, setExportTrigger] = useState(0)

  const [budgetModalOpen, setBudgetModalOpen] = useState(false)
  const [budgetForm, setBudgetForm] = useState({ allocatedAmount: '', notes: '' })
  const [savingBudget, setSavingBudget] = useState(false)

  const [entryModalOpen, setEntryModalOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [entryForm, setEntryForm] = useState({
    expenseDate: defaultDateForMonth(currentYearMonth()),
    title: '',
    amount: '',
    paymentSource: 'ALLOCATED',
    paidByMemberId: '',
    reimbursed: false,
    notes: '',
  })
  const [savingEntry, setSavingEntry] = useState(false)
  const [deletingEntry, setDeletingEntry] = useState(null)
  const [viewingEntry, setViewingEntry] = useState(null)
  const [confirmingPaidEntry, setConfirmingPaidEntry] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [togglingId, setTogglingId] = useState(null)

  const loadSummary = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await expensesApi.summary(month)
      setSummary(data)
    } catch (err) {
      setError(err.message || 'Failed to load food expenses')
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    loadSummary()
    setSelectedWeek(null)
  }, [loadSummary])

  useEffect(() => {
    if (!isAdmin) return
    expensesApi
      .members()
      .then((data) => setMembers(Array.isArray(data) ? data : []))
      .catch(() => {})
  }, [isAdmin])

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'ACTIVE'),
    [members]
  )

  const allocated = Number(summary?.allocatedAmount || 0)
  const totalSpent = Number(summary?.totalSpent || 0)
  const allocatedSpent = Number(summary?.allocatedSpent || 0)
  const memberOwnSpent = Number(summary?.memberOwnSpent || 0)
  const memberOwnPending = Number(summary?.memberOwnPending || 0)
  const remainingAmount = Number(summary?.remainingAmount || 0)
  const overBudgetAmount = Number(summary?.overBudgetAmount || 0)
  const isOverBudget = overBudgetAmount > 0

  const usagePercent = useMemo(() => {
    if (allocated <= 0) return totalSpent > 0 ? 100 : 0
    return Math.round((totalSpent / allocated) * 100)
  }, [allocated, totalSpent])

  const weeklyMax = useMemo(() => {
    const weeks = summary?.weeklyBreakdown || []
    return weeks.reduce((max, w) => Math.max(max, Number(w.totalAmount || 0)), 0)
  }, [summary])

  const filteredEntries = useMemo(() => {
    const all = summary?.entries || []
    if (!selectedWeek) return all
    const week = (summary?.weeklyBreakdown || []).find((w) => w.weekNumber === selectedWeek)
    if (!week) return all
    return all.filter((e) => e.expenseDate >= week.startDate && e.expenseDate <= week.endDate)
  }, [summary, selectedWeek])

  const selectedWeekInfo = useMemo(() => {
    if (!selectedWeek) return null
    return (summary?.weeklyBreakdown || []).find((w) => w.weekNumber === selectedWeek) || null
  }, [summary, selectedWeek])

  const openBudgetModal = () => {
    setBudgetForm({
      allocatedAmount: summary ? String(Number(summary.allocatedAmount || 0)) : '',
      notes: summary?.budgetNotes || '',
    })
    setBudgetModalOpen(true)
  }

  const handleSaveBudget = async (event) => {
    event.preventDefault()
    setSavingBudget(true)
    setError('')
    setNotice('')
    try {
      const updated = await expensesApi.upsertBudget(month, {
        allocatedAmount: Number(budgetForm.allocatedAmount),
        notes: budgetForm.notes,
      })
      setSummary(updated)
      setBudgetModalOpen(false)
      setNotice(`Monthly food budget saved for ${formatMonthLabel(month)}.`)
    } catch (err) {
      setError(err.message || 'Failed to save monthly budget')
    } finally {
      setSavingBudget(false)
    }
  }

  const openEditEntryModal = (entry) => {
    setEditingEntry(entry)
    setEntryForm({
      expenseDate: entry.expenseDate,
      title: entry.title,
      amount: String(Number(entry.amount || 0)),
      paymentSource: entry.paymentSource,
      paidByMemberId: entry.paidByMemberId ? String(entry.paidByMemberId) : '',
      reimbursed: Boolean(entry.reimbursed),
      notes: entry.notes || '',
    })
    setEntryModalOpen(true)
  }

  const handleSaveEntry = async (event) => {
    event.preventDefault()
    setSavingEntry(true)
    setError('')
    setNotice('')

    if (entryForm.paymentSource === 'MEMBER_OWN' && !entryForm.paidByMemberId) {
      setError('Please select which member gave money for this expense.')
      setSavingEntry(false)
      return
    }

    const payload = {
      expenseDate: entryForm.expenseDate,
      title: entryForm.title.trim(),
      amount: Number(entryForm.amount),
      paymentSource: entryForm.paymentSource,
      paidByMemberId:
        entryForm.paymentSource === 'MEMBER_OWN' ? Number(entryForm.paidByMemberId) : null,
      reimbursed: entryForm.paymentSource === 'MEMBER_OWN' ? Boolean(entryForm.reimbursed) : false,
      notes: entryForm.notes,
    }

    try {
      const savedMonth = entryForm.expenseDate.slice(0, 7)
      if (editingEntry) {
        await expensesApi.updateEntry(editingEntry.id, payload)
        setNotice('Expense entry updated.')
      } else {
        await expensesApi.createEntry(payload)
        setNotice('Expense entry added.')
      }
      setEntryModalOpen(false)
      if (savedMonth && savedMonth !== month) {
        setMonth(savedMonth)
      } else {
        await loadSummary()
      }
    } catch (err) {
      setError(err.message || 'Failed to save expense entry')
    } finally {
      setSavingEntry(false)
    }
  }

  const handleConfirmMarkPaid = async () => {
    if (!confirmingPaidEntry) return
    const entry = confirmingPaidEntry
    setTogglingId(entry.id)
    setError('')
    setNotice('')
    try {
      await expensesApi.setReimbursed(entry.id, true)
      setConfirmingPaidEntry(null)
      await loadSummary()
      setNotice(`Marked ${entry.paidByMemberName || 'member'} as Paid. This cannot be reversed.`)
    } catch (err) {
      setError(err.message || 'Failed to mark reimbursement as paid')
    } finally {
      setTogglingId(null)
    }
  }

  const handleDeleteEntry = async () => {
    if (!deletingEntry) return
    setDeleting(true)
    setError('')
    setNotice('')
    try {
      await expensesApi.deleteEntry(deletingEntry.id)
      setDeletingEntry(null)
      await loadSummary()
      setNotice('Expense entry deleted.')
    } catch (err) {
      setError(err.message || 'Failed to delete expense entry')
    } finally {
      setDeleting(false)
    }
  }

  const enteredAmountNumber = Number(entryForm.amount || 0)
  const projectedRemaining =
    remainingAmount + (editingEntry ? Number(editingEntry.amount || 0) : 0) - enteredAmountNumber
  const entryExceedsAllocation =
    entryForm.paymentSource === 'ALLOCATED' &&
    allocated > 0 &&
    enteredAmountNumber > 0 &&
    projectedRemaining < 0

  const kpiItems = [
    {
      label: 'Monthly Allocated',
      value: formatInr(allocated),
      badge: allocated > 0 ? <Badge tone="info">Budget Set</Badge> : <Badge tone="neutral">Not Set</Badge>,
      meta: summary?.budgetNotes || formatMonthLabel(month),
    },
    {
      label: 'Total Spent',
      value: formatInr(totalSpent),
      badge: <Badge tone="neutral">{usagePercent}%</Badge>,
      meta: `Budget ${formatInr(allocatedSpent)} · Own ${formatInr(memberOwnSpent)}`,
    },
    {
      label: isOverBudget ? 'Over Budget By' : 'Remaining Balance',
      value: formatInr(isOverBudget ? overBudgetAmount : remainingAmount),
      badge: isOverBudget ? (
        <Badge tone="danger">Shortfall</Badge>
      ) : (
        <Badge tone="success">Available</Badge>
      ),
      meta: isOverBudget
        ? 'Member own money may be needed'
        : 'Left from allocated food budget',
    },
    {
      label: 'Member Own Money',
      value: formatInr(memberOwnSpent),
      badge:
        memberOwnPending > 0 ? (
          <Badge tone="warning">Pending</Badge>
        ) : (
          <Badge tone="success">Settled</Badge>
        ),
      meta:
        memberOwnPending > 0
          ? `${formatInr(memberOwnPending)} pending payback`
          : 'No pending reimbursements',
    },
  ]

  const columns = [
    {
      key: 'expenseDate',
      header: 'Date',
      headerStyle: { width: '108px' },
      render: (row) => (
        <span className="tabular-nums" style={{ whiteSpace: 'nowrap', fontWeight: 600, fontSize: '0.82rem' }}>
          {formatDmyDate(row.expenseDate)}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Description',
      cellStyle: { minWidth: 0 },
      render: (row) => (
        <button
          type="button"
          className="expense-desc-trigger"
          onClick={() => setViewingEntry(row)}
          title="Click to view full expense details"
        >
          <div className="expense-desc-title">{row.title}</div>
          <div className="expense-desc-sub">View details</div>
        </button>
      ),
    },
    {
      key: 'paidByMemberName',
      header: 'Paid By / Source',
      headerStyle: { width: '180px' },
      render: (row) =>
        row.paymentSource === 'MEMBER_OWN' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
            <MemberAvatar
              name={row.paidByMemberName || 'Member'}
              src={row.paidByMemberProfilePhoto}
              size={24}
              tone="cooking"
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {row.paidByMemberName || 'Member'}
              </div>
              <Badge tone="warning">Own</Badge>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>Food Fund</span>
            <Badge tone="info">Allocated</Badge>
          </div>
        ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      headerStyle: { width: '104px' },
      render: (row) => (
        <strong className="tabular-nums" style={{ whiteSpace: 'nowrap', fontSize: '0.86rem' }}>
          {formatInr(row.amount)}
        </strong>
      ),
    },
    {
      key: 'reimbursed',
      header: 'Status',
      headerStyle: { width: '92px' },
      render: (row) => {
        if (row.paymentSource !== 'MEMBER_OWN') {
          return <span style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>—</span>
        }
        return row.reimbursed ? (
          <Badge tone="success">Paid</Badge>
        ) : (
          <Badge tone="warning">Pending</Badge>
        )
      },
    },
    ...(isAdmin
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            headerStyle: { width: '112px' },
            render: (row) => (
              <div className="member-actions-cell">
                <Button size="sm" variant="secondary" onClick={() => openEditEntryModal(row)}>
                  Edit
                </Button>
                <RowActionsMenu
                  label={`Actions for ${row.title}`}
                  items={[
                    row.paymentSource === 'MEMBER_OWN'
                      ? row.reimbursed
                        ? {
                            key: 'reimbursed-locked',
                            label: 'Paid (Locked)',
                            disabled: true,
                            title: 'Paid status cannot be reversed',
                          }
                        : {
                            key: 'reimburse',
                            label: 'Mark Paid',
                            tone: 'success',
                            disabled: togglingId === row.id,
                            onClick: () => setConfirmingPaidEntry(row),
                          }
                      : null,
                    {
                      key: 'delete',
                      label: 'Delete Entry',
                      tone: 'danger',
                      dividerBefore: row.paymentSource === 'MEMBER_OWN',
                      onClick: () => setDeletingEntry(row),
                    },
                  ]}
                />
              </div>
            ),
          },
        ]
      : []),
  ]

  const handleBillSuccess = useCallback((msg) => {
    setError('')
    setNotice(msg || '')
  }, [])

  const handleBillError = useCallback((msg) => {
    setError(msg || '')
  }, [])

  return (
    <div className="stack-lg">
      <div className="page-header no-print">
        <div>
          <div className="row-wrap" style={{ gap: '0.6rem', alignItems: 'center' }}>
            <h1 className="page-title">Expense &amp; Analytics</h1>
            {isAdmin ? (
              <Badge tone="info">{isTrueAdmin ? 'Admin Editable' : 'Finance Manager'}</Badge>
            ) : (
              <Badge tone="neutral">View Only</Badge>
            )}
          </div>
          <p className="page-subtitle">
            {isAdmin
              ? 'Manage monthly food budgets, weekly spending, member contributions, bill verification, and analytics.'
              : 'View monthly food budget allocation, weekly and monthly spending, and member extra contributions.'}
          </p>
        </div>

        <div className="row-wrap" style={{ gap: '0.6rem', alignItems: 'flex-end' }}>
          <InputField
            label="Month"
            name="expenseMonth"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentYearMonth())}
          />
          {isAdmin && (
            <>
              <Button variant="secondary" onClick={openBudgetModal}>
                {allocated > 0 ? 'Edit Budget' : 'Set Budget'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setExportTrigger((n) => n + 1)}
              >
                <Icon name="download" size={16} />
                <span>Export Excel</span>
              </Button>
              <Button variant="secondary" onClick={() => window.print()}>
                <Icon name="printer" size={16} />
                <span>Print Report</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setNotice('')}>
        {notice}
      </Alert>

      {loading && !summary ? (
        <Card className="no-print">
          <LoadingSpinner label="Loading expense summary..." />
        </Card>
      ) : (
        <div className="stack-lg no-print">
          {summary?.archived && (
            <Alert tone="info">
              Viewing <strong>archived monthly summary</strong> for{' '}
              <strong>{formatMonthLabel(month)}</strong> ({summary.archivedEntryCount || 0} expense
              entries preserved). Individual bill photos and line entries for this month were
              cleaned up to save database storage.
            </Alert>
          )}
          <KpiStrip items={kpiItems} />

          <Card
            title={`${formatMonthLabel(month)} Budget Usage`}
            subtitle={
              isOverBudget
                ? `Budget exceeded by ${formatInr(overBudgetAmount)}. Track extra amounts paid by members below.`
                : allocated > 0
                  ? `${formatInr(totalSpent)} spent of ${formatInr(allocated)} allocated`
                  : isAdmin
                    ? 'Set a monthly food allocation to track remaining balance.'
                    : 'Admin has not set a food budget allocation for this month yet.'
            }
            icon="wallet"
            actions={
              <div className="expense-view-tabs" role="tablist" aria-label="Expense view mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'monthly'}
                  className={`expense-view-tab ${viewMode === 'monthly' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('monthly')
                    setSelectedWeek(null)
                  }}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'weekly'}
                  className={`expense-view-tab ${viewMode === 'weekly' ? 'active' : ''}`}
                  onClick={() => setViewMode('weekly')}
                >
                  Weekly
                </button>
              </div>
            }
          >
            <div className="stack-md">
              <div>
                <div
                  className="row-wrap"
                  style={{
                    justifyContent: 'space-between',
                    marginBottom: '0.4rem',
                    fontSize: '0.84rem',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  <span>Spent: {formatInr(totalSpent)}</span>
                  <span>
                    {allocated > 0 ? `${usagePercent}% of ${formatInr(allocated)}` : 'No budget set'}
                  </span>
                </div>
                <div className="expense-meter-track" aria-label="Monthly budget usage">
                  <div
                    className={`expense-meter-fill ${
                      isOverBudget ? 'over' : usagePercent >= 80 ? 'warn' : ''
                    }`.trim()}
                    style={{ width: `${Math.min(100, usagePercent)}%` }}
                  />
                </div>
              </div>

              {viewMode === 'weekly' && (
                <div className="stack-sm">
                  <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)' }}>
                      Click any week to filter the expense list below.
                    </span>
                    {selectedWeek && (
                      <Button size="sm" variant="ghost" onClick={() => setSelectedWeek(null)}>
                        Show All Month
                      </Button>
                    )}
                  </div>
                  <div className="expense-week-grid">
                    {(summary?.weeklyBreakdown || []).map((week) => {
                      const ratio =
                        weeklyMax > 0
                          ? Math.round((Number(week.totalAmount || 0) / weeklyMax) * 100)
                          : 0
                      const isActive = selectedWeek === week.weekNumber
                      return (
                        <button
                          key={week.weekNumber}
                          type="button"
                          className={`expense-week-card ${isActive ? 'active' : ''}`}
                          onClick={() =>
                            setSelectedWeek(isActive ? null : week.weekNumber)
                          }
                        >
                          <div className="expense-week-title">{week.label}</div>
                          <div className="expense-week-amount">{formatInr(week.totalAmount)}</div>
                          <div className="expense-week-bar">
                            <div
                              className="expense-week-bar-fill"
                              style={{ width: `${ratio}%` }}
                            />
                          </div>
                          <div className="expense-week-meta">
                            {week.entryCount} {week.entryCount === 1 ? 'entry' : 'entries'}
                            {Number(week.memberOwnAmount) > 0
                              ? ` · Own ${formatInr(week.memberOwnAmount)}`
                              : ''}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card
            title="Member Extra Contributions"
            subtitle="Members who spent their own money for food in this month"
            icon="members"
          >
            {(summary?.memberContributions || []).length === 0 ? (
              <EmptyState
                title="No extra member payments recorded"
                description="When the allocated food budget is not enough, entries recorded under Member Own Money will appear here showing who paid."
              />
            ) : (
              <div className="expense-contrib-list">
                {summary.memberContributions.map((contrib) => (
                  <div key={contrib.memberId} className="expense-contrib-card">
                    <div className="row-wrap" style={{ gap: '0.6rem', alignItems: 'center' }}>
                      <MemberAvatar
                        name={contrib.memberName}
                        src={contrib.memberProfilePhoto}
                        size={36}
                        tone="cooking"
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                          {contrib.memberName}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                          {contrib.memberCode} · {contrib.entryCount}{' '}
                          {contrib.entryCount === 1 ? 'entry' : 'entries'}
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: '1.25rem',
                        fontWeight: 800,
                        letterSpacing: '-0.02em',
                        marginTop: '0.2rem',
                      }}
                    >
                      {formatInr(contrib.totalAmount)}
                    </div>
                    <div className="row-wrap" style={{ gap: '0.4rem' }}>
                      {Number(contrib.pendingAmount) > 0 && (
                        <Badge tone="warning">Pending {formatInr(contrib.pendingAmount)}</Badge>
                      )}
                      {Number(contrib.reimbursedAmount) > 0 && (
                        <Badge tone="success">Paid Back {formatInr(contrib.reimbursedAmount)}</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            title={
              selectedWeekInfo
                ? `Expense Entries — ${selectedWeekInfo.label}`
                : `Expense Entries — ${formatMonthLabel(month)}`
            }
            subtitle={
              isAdmin
                ? 'Automatically calculated from verified bills. Mark member reimbursements or edit entries below.'
                : 'Read-only expense summary automatically calculated from verified bills.'
            }
            icon="receipt"
            actions={
              selectedWeek ? (
                <Button size="sm" variant="secondary" onClick={() => setSelectedWeek(null)}>
                  Clear Week Filter
                </Button>
              ) : null
            }
          >
            <div className="desktop-only expense-table-no-scroll">
              <DataTable
                columns={columns}
                rows={filteredEntries}
                rowKey={(row) => row.id}
                emptyTitle={
                  summary?.archived
                    ? 'Individual entries archived'
                    : 'No food expenses recorded yet'
                }
                emptyDescription={
                  summary?.archived
                    ? `Totals, weekly spend, and member contributions are preserved in the archived summary above (${summary.archivedEntryCount || 0} entries).`
                    : 'Verified bills from the Billing section automatically appear here.'
                }
              />
            </div>

            <div className="mobile-only">
              {filteredEntries.length === 0 ? (
                <EmptyState
                  title={
                    summary?.archived
                      ? 'Individual entries archived'
                      : 'No food expenses recorded yet'
                  }
                  description={
                    summary?.archived
                      ? `Totals, weekly spend, and member contributions are preserved in the archived summary above (${summary.archivedEntryCount || 0} entries).`
                      : 'Verified bills from the Billing section automatically appear here.'
                  }
                />
              ) : (
                <div className="mobile-feed-list">
                  {filteredEntries.map((row) => (
                    <div key={row.id} className="mobile-feed-card">
                      <div className="mobile-feed-head">
                        <div className="row-wrap" style={{ gap: '0.4rem' }}>
                          {row.paymentSource === 'MEMBER_OWN' ? (
                            <Badge tone="warning">Member Own</Badge>
                          ) : (
                            <Badge tone="info">Allocated</Badge>
                          )}
                          {row.paymentSource === 'MEMBER_OWN' &&
                            (row.reimbursed ? (
                              <Badge tone="success">Reimbursed</Badge>
                            ) : (
                              <Badge tone="warning">Pending</Badge>
                            ))}
                        </div>
                        <strong>{formatInr(row.amount)}</strong>
                      </div>
                      <div style={{ fontWeight: 700, marginTop: '0.35rem' }}>{row.title}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        {formatDisplayDate(row.expenseDate)}
                        {row.paymentSource === 'MEMBER_OWN'
                          ? ` · Paid by ${row.paidByMemberName || 'Member'}`
                          : ' · Hostel Food Fund'}
                      </div>
                      {row.notes && (
                        <button
                          type="button"
                          onClick={() => setViewingEntry(row)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            marginTop: '0.25rem',
                            textAlign: 'left',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            color: 'var(--color-primary-text)',
                            fontWeight: 700,
                            textDecoration: 'underline',
                          }}
                        >
                          View details
                        </button>
                      )}
                      {isAdmin && (
                        <div className="row-wrap" style={{ gap: '0.4rem', marginTop: '0.65rem' }}>
                          {row.paymentSource === 'MEMBER_OWN' && !row.reimbursed && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={togglingId === row.id}
                              onClick={() => setConfirmingPaidEntry(row)}
                            >
                              Mark Paid
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => openEditEntryModal(row)}>
                            Edit
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setDeletingEntry(row)}>
                            Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {isAdmin && (
        <BillAnalyticsAndQueue
          selectedMonth={month}
          summary={summary}
          exportTrigger={exportTrigger}
          onSuccess={handleBillSuccess}
          onError={handleBillError}
        />
      )}

      <Modal
        open={Boolean(viewingEntry)}
        title={viewingEntry ? viewingEntry.title : 'Expense Details'}
        onClose={() => setViewingEntry(null)}
        footer={
          <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
            {isAdmin && viewingEntry?.paymentSource === 'MEMBER_OWN' && !viewingEntry.reimbursed && (
              <Button
                variant="secondary"
                disabled={togglingId === viewingEntry.id}
                onClick={() => {
                  const target = viewingEntry
                  setViewingEntry(null)
                  setConfirmingPaidEntry(target)
                }}
              >
                Mark Paid
              </Button>
            )}
            {isAdmin && viewingEntry && (
              <Button
                variant="secondary"
                onClick={() => {
                  const target = viewingEntry
                  setViewingEntry(null)
                  openEditEntryModal(target)
                }}
              >
                Edit
              </Button>
            )}
            <Button variant="primary" onClick={() => setViewingEntry(null)}>
              Close
            </Button>
          </div>
        }
      >
        {viewingEntry && (
          <div className="stack-md">
            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="row-wrap" style={{ gap: '0.4rem' }}>
                {viewingEntry.paymentSource === 'MEMBER_OWN' ? (
                  <Badge tone="warning">Member Own</Badge>
                ) : (
                  <Badge tone="info">Allocated</Badge>
                )}
                {viewingEntry.paymentSource === 'MEMBER_OWN' &&
                  (viewingEntry.reimbursed ? (
                    <Badge tone="success">Reimbursed</Badge>
                  ) : (
                    <Badge tone="warning">Pending Payback</Badge>
                  ))}
              </div>
              <strong style={{ fontSize: '1.15rem' }}>{formatInr(viewingEntry.amount)}</strong>
            </div>

            <div className="manual-day-card stack-sm">
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                Date: <strong style={{ color: 'var(--color-text-primary)' }}>{formatDisplayDate(viewingEntry.expenseDate)}</strong>
              </div>
              {viewingEntry.paymentSource === 'MEMBER_OWN' ? (
                <div className="row-wrap" style={{ gap: '0.5rem' }}>
                  <MemberAvatar
                    name={viewingEntry.paidByMemberName || 'Member'}
                    src={viewingEntry.paidByMemberProfilePhoto}
                    size={28}
                    tone="cooking"
                  />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                    {viewingEntry.paidByMemberName || 'Member'}
                    {viewingEntry.paidByMemberCode ? ` (${viewingEntry.paidByMemberCode})` : ''}
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: 'var(--text-sm)' }}>Paid from Hostel Food Fund</div>
              )}
            </div>

            <div className="stack-sm">
              <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                Full Description / Items
              </div>
              {viewingEntry.notes ? (
                <div className="manual-day-card" style={{ fontSize: 'var(--text-sm)', lineHeight: 1.6 }}>
                  {viewingEntry.notes.includes('Rs.') && viewingEntry.notes.includes(', ') ? (
                    <ul style={{ margin: 0, paddingLeft: '1.15rem' }}>
                      {viewingEntry.notes.split(/,\s*(?=[A-Za-z])/).map((item, idx) => (
                        <li key={idx}>{item.trim()}</li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ whiteSpace: 'pre-wrap' }}>{viewingEntry.notes}</div>
                  )}
                </div>
              ) : (
                <div className="field-hint">No additional notes or item breakdown recorded.</div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {isAdmin && (
        <>
          <Modal
            open={budgetModalOpen}
            centered
            compact
            title={`Food Budget — ${formatMonthLabel(month)}`}
            onClose={() => setBudgetModalOpen(false)}
            footer={
              <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="ghost" onClick={() => setBudgetModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="expense-budget-form"
                  variant="primary"
                  disabled={savingBudget}
                >
                  {savingBudget ? 'Saving...' : 'Save Budget'}
                </Button>
              </div>
            }
          >
            <form id="expense-budget-form" className="stack-md" onSubmit={handleSaveBudget}>
              <InputField
                label="Allocated Amount (₹)"
                name="allocatedAmount"
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="e.g. 15000"
                value={budgetForm.allocatedAmount}
                onChange={(e) =>
                  setBudgetForm((prev) => ({ ...prev, allocatedAmount: e.target.value }))
                }
              />
              <TextareaField
                label="Notes (optional)"
                name="budgetNotes"
                rows={3}
                maxLength={500}
                placeholder="e.g. Monthly food allocation for dinner & groceries"
                value={budgetForm.notes}
                onChange={(e) => setBudgetForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </form>
          </Modal>

          <Modal
            open={entryModalOpen}
            centered
            title={editingEntry ? 'Edit Food Expense' : 'Add Food Expense'}
            onClose={() => setEntryModalOpen(false)}
            footer={
              <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="ghost" onClick={() => setEntryModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="expense-entry-form"
                  variant="primary"
                  disabled={savingEntry}
                >
                  {savingEntry ? 'Saving...' : editingEntry ? 'Update Expense' : 'Save Expense'}
                </Button>
              </div>
            }
          >
            <form id="expense-entry-form" className="stack-md" onSubmit={handleSaveEntry}>
              <div className="expense-form-grid">
                <InputField
                  label="Date"
                  name="expenseDate"
                  type="date"
                  required
                  value={entryForm.expenseDate}
                  onChange={(e) =>
                    setEntryForm((prev) => ({ ...prev, expenseDate: e.target.value }))
                  }
                />
                <InputField
                  label="Amount (₹)"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 850"
                  value={entryForm.amount}
                  onChange={(e) => setEntryForm((prev) => ({ ...prev, amount: e.target.value }))}
                />
              </div>

              <InputField
                label="Description"
                name="title"
                required
                maxLength={180}
                placeholder="e.g. Week 2 Vegetables, Rice, Oil"
                value={entryForm.title}
                onChange={(e) => setEntryForm((prev) => ({ ...prev, title: e.target.value }))}
              />

              <SelectField
                label="Payment Source"
                name="paymentSource"
                value={entryForm.paymentSource}
                disabled={Boolean(editingEntry?.reimbursed)}
                hint={editingEntry?.reimbursed ? 'Locked after marking as Paid.' : undefined}
                onChange={(e) =>
                  setEntryForm((prev) => ({
                    ...prev,
                    paymentSource: e.target.value,
                    paidByMemberId: e.target.value === 'MEMBER_OWN' ? prev.paidByMemberId : '',
                    reimbursed: e.target.value === 'MEMBER_OWN' ? prev.reimbursed : false,
                  }))
                }
              >
                <option value="ALLOCATED">Allocated Food Budget</option>
                <option value="MEMBER_OWN">Member Own Money (Budget not enough)</option>
              </SelectField>

              {entryExceedsAllocation && (
                <Alert tone="warning">
                  This exceeds the remaining allocated budget by{' '}
                  <strong>{formatInr(Math.abs(projectedRemaining))}</strong>. If a member paid from
                  their own money, switch Payment Source to <strong>Member Own Money</strong> and
                  select who paid.
                </Alert>
              )}

              {entryForm.paymentSource === 'MEMBER_OWN' && (
                <div className="stack-sm">
                  <SelectField
                    label="Who Gave the Money?"
                    name="paidByMemberId"
                    required
                    value={entryForm.paidByMemberId}
                    onChange={(e) =>
                      setEntryForm((prev) => ({ ...prev, paidByMemberId: e.target.value }))
                    }
                  >
                    <option value="">Select member...</option>
                    {(activeMembers.length > 0 ? activeMembers : members).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.memberCode})
                      </option>
                    ))}
                  </SelectField>

                  <label className="expense-checkbox-row">
                    <input
                      type="checkbox"
                      checked={entryForm.reimbursed}
                      disabled={Boolean(editingEntry?.reimbursed)}
                      onChange={(e) =>
                        setEntryForm((prev) => ({ ...prev, reimbursed: e.target.checked }))
                      }
                    />
                    <span>
                      {editingEntry?.reimbursed
                        ? 'Already reimbursed (Locked — cannot be reversed)'
                        : 'Already reimbursed to this member'}
                    </span>
                  </label>
                </div>
              )}

              <TextareaField
                label="Notes (optional)"
                name="notes"
                rows={2}
                maxLength={500}
                placeholder="Shop name or extra details..."
                value={entryForm.notes}
                onChange={(e) => setEntryForm((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </form>
          </Modal>

          <Modal
            open={Boolean(confirmingPaidEntry)}
            centered
            compact
            title="Mark as Paid?"
            onClose={() => !togglingId && setConfirmingPaidEntry(null)}
            footer={
              <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button
                  variant="ghost"
                  disabled={Boolean(togglingId)}
                  onClick={() => setConfirmingPaidEntry(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={Boolean(togglingId)}
                  onClick={handleConfirmMarkPaid}
                >
                  {togglingId ? 'Marking...' : 'Confirm Mark Paid'}
                </Button>
              </div>
            }
          >
            <div className="stack-sm" style={{ fontSize: 'var(--text-sm)' }}>
              <Alert tone="warning">
                <strong>This action cannot be reversed.</strong> Once marked as Paid, it cannot be
                changed back to Pending.
              </Alert>
              {confirmingPaidEntry && (
                <p style={{ margin: 0 }}>
                  Confirm that <strong>{formatInr(confirmingPaidEntry.amount)}</strong> has been
                  paid back to{' '}
                  <strong>{confirmingPaidEntry.paidByMemberName || 'this member'}</strong> for{' '}
                  <strong>{confirmingPaidEntry.title}</strong>?
                </p>
              )}
            </div>
          </Modal>

          <Modal
            open={Boolean(deletingEntry)}
            centered
            compact
            title="Delete Expense Entry"
            onClose={() => setDeletingEntry(null)}
            footer={
              <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                <Button variant="ghost" onClick={() => setDeletingEntry(null)}>
                  Cancel
                </Button>
                <Button variant="danger" disabled={deleting} onClick={handleDeleteEntry}>
                  {deleting ? 'Deleting...' : 'Delete'}
                </Button>
              </div>
            }
          >
            <p style={{ margin: 0 }}>
              Delete <strong>{deletingEntry?.title}</strong> (
              {formatInr(deletingEntry?.amount)})? This action cannot be undone.
            </p>
          </Modal>
        </>
      )}
    </div>
  )
}
