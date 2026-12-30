import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert } from '../components/Alert'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { InputField, SelectField } from '../components/FormFields'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { KpiStrip } from '../components/StatCard'
import { DataTable } from '../components/Table'
import { databaseApi } from '../services/api'
import { formatApiError } from '../services/apiClient'

const CLEANUP_TARGETS = [
  {
    value: 'ALL_OLD',
    label: 'All Cleanable Tables (Receipts, Bills, Expenses, Stories, Notifications, History)',
    needsDateRange: true,
  },
  {
    value: 'RECEIPTS',
    label: 'Receipt Photos only (keep bill records & totals)',
    needsDateRange: true,
  },
  {
    value: 'BILLS',
    label: 'Bill Records + Receipt Photos',
    needsDateRange: true,
  },
  {
    value: 'EXPENSE_ENTRIES',
    label: 'Expense Entries',
    needsDateRange: true,
  },
  {
    value: 'EXPIRED_STORIES',
    label: 'Expired Member Stories only',
    needsDateRange: false,
  },
  {
    value: 'STORIES',
    label: 'Member Stories',
    needsDateRange: true,
  },
  {
    value: 'NOTIFICATIONS',
    label: 'Notifications',
    needsDateRange: true,
  },
  {
    value: 'HISTORY',
    label: 'Assignment History',
    needsDateRange: true,
  },
]

const BREAKDOWN_LABELS = {
  RECEIPTS: 'Receipt Photos',
  BILLS: 'Bill Records',
  EXPENSE_ENTRIES: 'Expense Entries',
  STORIES: 'Member Stories',
  NOTIFICATIONS: 'Notifications',
  HISTORY: 'Assignment History',
}

function targetLabel(value) {
  return CLEANUP_TARGETS.find((t) => t.value === value)?.label || value
}

function toIsoDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getPresetRange(preset) {
  const now = new Date()
  if (preset === 'ALL') {
    return { from: '2020-01-01', to: toIsoDate(now) }
  }
  if (preset === 'THIS_MONTH') {
    return {
      from: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    }
  }
  const monthsAgo = Number(preset) || 1
  const cutoff = new Date(now)
  cutoff.setMonth(cutoff.getMonth() - monthsAgo)
  return {
    from: '2020-01-01',
    to: toIsoDate(cutoff),
  }
}

export function DatabasePage() {
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const [cleanupModalOpen, setCleanupModalOpen] = useState(false)
  const [cleanupTarget, setCleanupTarget] = useState('ALL_OLD')
  const [cleanupFrom, setCleanupFrom] = useState(() => getPresetRange('1').from)
  const [cleanupTo, setCleanupTo] = useState(() => getPresetRange('1').to)
  const [cleanupConfirmed, setCleanupConfirmed] = useState(false)
  const [cleanupBusy, setCleanupBusy] = useState(false)
  const [reclaiming, setReclaiming] = useState(false)
  const [preview, setPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await databaseApi.overview()
      setOverview(data)
    } catch (err) {
      setError(formatApiError(err, 'Failed to load database status'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const storage = overview?.storage
  const tables = overview?.tables || []

  const usedMb = Number(storage?.usedMb ?? 0)
  const limitMb = Number(storage?.limitMb ?? 500)
  const alertThresholdMb = Number(storage?.alertThresholdMb ?? 450)
  const remainingMb = Math.max(0, Number((limitMb - usedMb).toFixed(2)))
  const usagePercent = limitMb > 0 ? Math.min(100, Math.round((usedMb / limitMb) * 100)) : 0
  const isAlert = Boolean(storage?.alertTriggered)

  const selectedTargetMeta = useMemo(
    () => CLEANUP_TARGETS.find((t) => t.value === cleanupTarget) || CLEANUP_TARGETS[0],
    [cleanupTarget]
  )

  useEffect(() => {
    if (!cleanupModalOpen) return undefined
    if (selectedTargetMeta.needsDateRange && (!cleanupFrom || !cleanupTo || cleanupFrom > cleanupTo)) {
      setPreview(null)
      return undefined
    }
    let cancelled = false
    setPreviewLoading(true)
    databaseApi
      .preview({
        target: cleanupTarget,
        fromDate: selectedTargetMeta.needsDateRange ? cleanupFrom : null,
        toDate: selectedTargetMeta.needsDateRange ? cleanupTo : null,
      })
      .then((res) => {
        if (!cancelled) setPreview(res)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [cleanupModalOpen, cleanupTarget, cleanupFrom, cleanupTo, selectedTargetMeta.needsDateRange])

  const openCleanupFor = (targetKey, preset = 'ALL') => {
    const valid = CLEANUP_TARGETS.some((t) => t.value === targetKey) ? targetKey : 'ALL_OLD'
    const range = getPresetRange(preset)
    setCleanupTarget(valid)
    setCleanupFrom(range.from)
    setCleanupTo(range.to)
    setCleanupConfirmed(false)
    setPreview(null)
    setCleanupModalOpen(true)
  }

  const applyPreset = (preset) => {
    const range = getPresetRange(preset)
    setCleanupFrom(range.from)
    setCleanupTo(range.to)
    setCleanupConfirmed(false)
  }

  const handleCleanupSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFeedback('')

    if (selectedTargetMeta.needsDateRange) {
      if (!cleanupFrom || !cleanupTo) {
        setError('Please select both From Date and To Date.')
        return
      }
      if (cleanupFrom > cleanupTo) {
        setError('From Date cannot be after To Date.')
        return
      }
    }

    if (!cleanupConfirmed) {
      setError('Please confirm the checkbox before permanently deleting data.')
      return
    }

    setCleanupBusy(true)
    try {
      const payload = {
        target: cleanupTarget,
        fromDate: selectedTargetMeta.needsDateRange ? cleanupFrom : null,
        toDate: selectedTargetMeta.needsDateRange ? cleanupTo : null,
      }
      const res = await databaseApi.cleanup(payload)
      const count = res?.affectedCount ?? 0
      const beforeMb = res?.beforeUsedMb
      const afterMb = res?.afterUsedMb
      const reclaimedMb = res?.reclaimedMb ?? 0
      setCleanupModalOpen(false)
      if (typeof beforeMb === 'number' && typeof afterMb === 'number') {
        setFeedback(
          `Deleted ${count} record(s) from "${targetLabel(cleanupTarget)}". Storage recalculated: ${beforeMb} MB → ${afterMb} MB` +
            (reclaimedMb > 0 ? ` (${reclaimedMb} MB reclaimed).` : '.')
        )
      } else {
        setFeedback(`Deleted ${count} record(s) from "${targetLabel(cleanupTarget)}".`)
      }
      await loadOverview()
    } catch (err) {
      setError(formatApiError(err, 'Database cleanup failed'))
    } finally {
      setCleanupBusy(false)
    }
  }

  const handleReclaimSpace = async () => {
    setReclaiming(true)
    setError('')
    setFeedback('')
    try {
      const res = await databaseApi.reclaim()
      const beforeMb = res?.beforeUsedMb ?? usedMb
      const afterMb = res?.afterUsedMb ?? usedMb
      const reclaimedMb = res?.reclaimedMb ?? 0
      setFeedback(
        `Storage recalculated (${beforeMb} MB → ${afterMb} MB)` +
          (reclaimedMb > 0 ? `, reclaimed ${reclaimedMb} MB.` : '. Note: tiny text rows use only a few KB.')
      )
      await loadOverview()
    } catch (err) {
      setError(formatApiError(err, 'Unable to reclaim database storage'))
    } finally {
      setReclaiming(false)
    }
  }

  const matchingCount = Number(preview?.matchingCount ?? 0)
  const breakdownEntries = preview?.breakdown ? Object.entries(preview.breakdown) : []

  const kpiItems = [
    {
      label: 'Used Storage',
      value: `${usedMb} MB`,
      badge: isAlert ? <Badge tone="danger">Alert</Badge> : <Badge tone="info">{usagePercent}%</Badge>,
      meta: `of ${limitMb} MB database limit`,
    },
    {
      label: 'Available Space',
      value: `${remainingMb} MB`,
      badge: isAlert ? <Badge tone="warning">Low</Badge> : <Badge tone="success">Healthy</Badge>,
      meta: 'Remaining before limit',
    },
    {
      label: 'Alert Threshold',
      value: `${alertThresholdMb} MB`,
      badge: <Badge tone="neutral">Manual Only</Badge>,
      meta: 'Never deletes automatically',
    },
    {
      label: 'Total Rows Tracked',
      value: tables.reduce((sum, t) => sum + Number(t.rowCount || 0), 0),
      badge: <Badge tone="neutral">{tables.length} Tables</Badge>,
      meta: 'Across key hostel modules',
    },
  ]

  const columns = [
    {
      key: 'label',
      header: 'Table / Data Type',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>{row.label}</div>
          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            {row.description}
          </div>
        </div>
      ),
    },
    {
      key: 'rowCount',
      header: 'Rows',
      align: 'right',
      render: (row) => <strong className="tabular-nums">{Number(row.rowCount || 0)}</strong>,
    },
    {
      key: 'status',
      header: 'Policy',
      render: (row) =>
        row.cleanable ? (
          <Badge tone="warning">Cleanable</Badge>
        ) : (
          <Badge tone="neutral">Protected</Badge>
        ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (row) =>
        row.cleanable ? (
          <Button size="sm" variant="danger" onClick={() => openCleanupFor(row.key, 'ALL')}>
            Clean Up
          </Button>
        ) : (
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            Protected
          </span>
        ),
    },
  ]

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <div className="row-wrap" style={{ gap: '0.6rem', alignItems: 'center' }}>
            <h1 className="page-title">Database Management</h1>
            <Badge tone="info">Admin Only</Badge>
          </div>
          <p className="page-subtitle">
            Monitor Supabase database storage, inspect table row counts, and safely delete old data when nearing the storage limit.
          </p>
        </div>

        <div className="row-wrap" style={{ gap: '0.6rem' }}>
          <Button variant="secondary" onClick={loadOverview} disabled={loading || reclaiming}>
            Refresh
          </Button>
          <Button variant="secondary" onClick={handleReclaimSpace} disabled={loading || reclaiming}>
            {reclaiming ? 'Recalculating...' : 'Reclaim Space'}
          </Button>
          <Button variant="danger" onClick={() => openCleanupFor('ALL_OLD', '1')}>
            Delete Old Data
          </Button>
        </div>
      </div>

      {isAlert && (
        <Alert tone="error">
          <strong>
            Storage Alert ({usedMb} MB / {limitMb} MB):
          </strong>{' '}
          Database usage has crossed {alertThresholdMb} MB. No data is deleted automatically — review the tables below and clean up old data manually.
        </Alert>
      )}

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {loading && !overview ? (
        <Card>
          <LoadingSpinner label="Loading database metrics..." />
        </Card>
      ) : (
        <>
          <KpiStrip items={kpiItems} />

          <Card
            title="Storage Usage"
            subtitle="Nothing is ever deleted without explicit Admin confirmation"
            icon="database"
          >
            <div className="stack-sm">
              <div
                className="row-wrap"
                style={{
                  justifyContent: 'space-between',
                  fontSize: 'var(--text-sm)',
                  color: 'var(--color-text-secondary)',
                }}
              >
                <span>
                  Used: <strong>{usedMb} MB</strong>
                </span>
                <span>
                  {usagePercent}% of <strong>{limitMb} MB</strong> (alert at {alertThresholdMb} MB)
                </span>
              </div>
              <div className="expense-meter-track" aria-label="Database storage usage">
                <div
                  className={`expense-meter-fill ${
                    isAlert ? 'over' : usagePercent >= 70 ? 'warn' : ''
                  }`.trim()}
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
            </div>
          </Card>

          <Card
            title="Quick Cleanup Actions"
            subtitle="Safely free space by clearing expired stories or old receipt photos first"
            icon="database"
          >
            <div className="row-wrap" style={{ gap: '0.6rem' }}>
              <Button variant="secondary" onClick={() => openCleanupFor('RECEIPTS', '1')}>
                Clear Old Receipt Photos
              </Button>
              <Button variant="secondary" onClick={() => openCleanupFor('EXPIRED_STORIES', 'ALL')}>
                Delete Expired Stories
              </Button>
              <Button variant="secondary" onClick={() => openCleanupFor('NOTIFICATIONS', '1')}>
                Clear Old Notifications
              </Button>
              <Button variant="secondary" onClick={() => openCleanupFor('HISTORY', '1')}>
                Clear Old History Logs
              </Button>
            </div>
          </Card>

          <Card
            title="Database Tables & Row Counts"
            subtitle="Cleanable tables (Receipt Photos, Bill Records, Expense Entries, Member Stories, Notifications, Assignment History) vs Protected tables"
            icon="database"
            noPadding
          >
            <div className="desktop-only">
              <DataTable columns={columns} rows={tables} rowKey={(row) => row.key} />
            </div>

            <div className="mobile-only" style={{ padding: '0.85rem' }}>
              <div className="mobile-feed-list">
                {tables.map((row) => (
                  <div key={row.key} className="mobile-feed-card">
                    <div className="mobile-feed-head">
                      <div style={{ fontWeight: 700 }}>{row.label}</div>
                      <strong className="tabular-nums">{Number(row.rowCount || 0)} rows</strong>
                    </div>
                    <div className="mobile-feed-meta" style={{ marginTop: '0.25rem' }}>
                      {row.description}
                    </div>
                    <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: '0.6rem' }}>
                      {row.cleanable ? (
                        <Badge tone="warning">Cleanable</Badge>
                      ) : (
                        <Badge tone="neutral">Protected</Badge>
                      )}
                      {row.cleanable && (
                        <Button size="sm" variant="danger" onClick={() => openCleanupFor(row.key, 'ALL')}>
                          Clean Up
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </>
      )}

      <Modal
        open={cleanupModalOpen}
        centered
        title="Delete Database Records"
        onClose={() => !cleanupBusy && setCleanupModalOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCleanupModalOpen(false)}
              disabled={cleanupBusy}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="db-cleanup-form"
              variant="danger"
              disabled={cleanupBusy || !cleanupConfirmed || (preview && matchingCount === 0)}
            >
              {cleanupBusy
                ? 'Deleting...'
                : preview
                  ? `Delete ${matchingCount} Record(s)`
                  : 'Delete Selected Data'}
            </Button>
          </>
        }
      >
        <form id="db-cleanup-form" className="stack-md" onSubmit={handleCleanupSubmit}>
          <Alert tone={isAlert ? 'error' : 'warning'}>
            Storage: <strong>{usedMb} MB</strong> / {limitMb} MB. Protected tables (Members,
            Expense Budgets, Daily Food Records, Sign-Up Requests) are never touched.
          </Alert>

          <SelectField
            label="What to Delete *"
            name="cleanupTarget"
            value={cleanupTarget}
            onChange={(e) => {
              setCleanupTarget(e.target.value)
              setCleanupConfirmed(false)
            }}
            required
          >
            {CLEANUP_TARGETS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </SelectField>

          {selectedTargetMeta.needsDateRange && (
            <>
              <div className="row-wrap" style={{ gap: '0.4rem' }}>
                <Button type="button" variant="secondary" size="sm" onClick={() => applyPreset('THIS_MONTH')}>
                  This Month
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => applyPreset('1')}>
                  Older than 1 Month
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => applyPreset('2')}>
                  Older than 2 Months
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => applyPreset('3')}>
                  Older than 3 Months
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => applyPreset('ALL')}>
                  All Records
                </Button>
              </div>

              <div className="grid-two-col">
                <InputField
                  label="From Date *"
                  name="cleanupFrom"
                  type="date"
                  value={cleanupFrom}
                  onChange={(e) => setCleanupFrom(e.target.value)}
                  required
                />
                <InputField
                  label="To Date *"
                  name="cleanupTo"
                  type="date"
                  value={cleanupTo}
                  onChange={(e) => setCleanupTo(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          <div
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '12px',
              background: 'var(--color-surface-recessed)',
              border: '1px solid var(--color-border-subtle)',
              fontSize: 'var(--text-sm)',
            }}
          >
            {previewLoading ? (
              <span style={{ color: 'var(--color-text-muted)' }}>Checking matching records...</span>
            ) : preview ? (
              <div className="stack-sm">
                <div>
                  <strong>
                    {matchingCount} {matchingCount === 1 ? 'record' : 'records'}
                  </strong>{' '}
                  will be permanently deleted:
                </div>
                {breakdownEntries.length > 0 && (
                  <div className="row-wrap" style={{ gap: '0.4rem' }}>
                    {breakdownEntries.map(([key, count]) => (
                      <Badge key={key} tone={Number(count) > 0 ? 'warning' : 'neutral'}>
                        {BREAKDOWN_LABELS[key] || key}: {count}
                      </Badge>
                    ))}
                  </div>
                )}
                {matchingCount === 0 && (
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                    No records match this date range. Try clicking <strong>This Month</strong> or{' '}
                    <strong>All Records</strong> above.
                  </div>
                )}
              </div>
            ) : (
              <span style={{ color: 'var(--color-text-muted)' }}>
                Select a valid date range to preview matching records.
              </span>
            )}
          </div>

          <label className="expense-checkbox-row">
            <input
              type="checkbox"
              checked={cleanupConfirmed}
              onChange={(e) => setCleanupConfirmed(e.target.checked)}
              disabled={preview && matchingCount === 0}
            />
            <span>
              I approve permanently deleting{' '}
              <strong>
                {preview ? `${matchingCount} record(s)` : selectedTargetMeta.label}
              </strong>
              {selectedTargetMeta.needsDateRange ? ` (${cleanupFrom || '—'} to ${cleanupTo || '—'})` : ''}.
            </span>
          </label>
        </form>
      </Modal>
    </div>
  )
}
