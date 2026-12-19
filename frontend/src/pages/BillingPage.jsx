import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert } from '../components/Alert'
import { Badge } from '../components/Badge'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { InputField, SelectField, TextareaField } from '../components/FormFields'
import { Icon } from '../components/Icons'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { Modal } from '../components/Modal'
import { KpiStrip } from '../components/StatCard'
import { DataTable } from '../components/Table'
import { useAuth } from '../hooks/useAuth'
import { billsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import { formatTimestamp, todayIsoDate } from '../utils/date'
import { BILL_CATEGORIES, prepareReceiptImage } from '../utils/ocr'

const DEFAULT_SHOP_OPTIONS = [
  'Shop 1 (Update name)',
  'Shop 2 (Update name)',
  'Shop 3 (Update name)',
  'Shop 4 (Update name)',
  'Shop 5 (Update name)',
  'Shop 6 (Update name)',
]

const CATEGORY_COLORS = {
  VEGETABLES: '#16a34a',
  FLOUR_GRAINS: '#d97706',
  MASALA_SPICES: '#dc2626',
  GROCERIES: '#be1e1e',
  DAIRY_BEVERAGES: '#0f766e',
  GAS_UTILITIES: '#2563eb',
  OTHER: '#7c3aed',
}

function formatInr(value) {
  const num = Number(value || 0)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)
}

function categoryLabel(value) {
  return BILL_CATEGORIES.find((c) => c.value === value)?.label || value || 'Other'
}

function billStatusBadge(status) {
  switch (status) {
    case 'VERIFIED':
      return <Badge tone="success">Verified</Badge>
    case 'REJECTED':
      return <Badge tone="danger">Rejected</Badge>
    default:
      return <Badge tone="warning">Pending Review</Badge>
  }
}

function isoToDmy(isoValue) {
  const match = String(isoValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ''
  return `${match[3]}/${match[2]}/${match[1]}`
}

function dmyToIso(dmyValue) {
  const match = String(dmyValue || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return null
  const day = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  const year = Number.parseInt(match[3], 10)
  const check = new Date(year, month - 1, day)
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null
  }
  return `${match[3]}-${match[2]}-${match[1]}`
}

function formatDmyDate(value) {
  if (!value) return '—'
  return isoToDmy(value) || String(value)
}

function formatCsvTime(createdAt) {
  if (!createdAt) return '—'
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function BillingPage() {
  const { isAdmin } = useAuth()
  const fileInputRef = useRef(null)

  const today = todayIsoDate()
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [myBills, setMyBills] = useState([])
  const [adminBills, setAdminBills] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [storageStatus, setStorageStatus] = useState(null)
  const [shops, setShops] = useState([])
  const [shopsModalOpen, setShopsModalOpen] = useState(false)
  const [newShopName, setNewShopName] = useState('')
  const [shopBusy, setShopBusy] = useState(false)
  const [cleanupBusy, setCleanupBusy] = useState(false)
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false)
  const [cleanupFrom, setCleanupFrom] = useState('')
  const [cleanupTo, setCleanupTo] = useState('')
  const [cleanupMode, setCleanupMode] = useState('RECEIPTS')
  const [cleanupConfirmed, setCleanupConfirmed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  // Upload + OCR form state
  const [billDate, setBillDate] = useState(() => isoToDmy(today))
  const [shopChoice, setShopChoice] = useState(DEFAULT_SHOP_OPTIONS[0])
  const [vendorName, setVendorName] = useState(DEFAULT_SHOP_OPTIONS[0])
  const [category, setCategory] = useState('GROCERIES')
  const [customCategory, setCustomCategory] = useState('')
  const [totalAmount, setTotalAmount] = useState('')
  const [itemsSummary, setItemsSummary] = useState('')
  const [receiptImage, setReceiptImage] = useState('')
  const [receiptSizeKb, setReceiptSizeKb] = useState(0)
  const [compressingImage, setCompressingImage] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Inspect / Review modal state
  const [inspectBill, setInspectBill] = useState(null)
  const [adminNotes, setAdminNotes] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [suggestShopName, setSuggestShopName] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [myData, listData, analyticsData, storageData, shopsData] = await Promise.all([
        billsApi.my().catch(() => []),
        isAdmin
          ? billsApi.list({
              month: selectedMonth || undefined,
              category: categoryFilter || undefined,
              status: statusFilter || undefined,
            })
          : Promise.resolve([]),
        isAdmin ? billsApi.analytics(selectedMonth || undefined) : Promise.resolve(null),
        isAdmin ? billsApi.storageStatus().catch(() => null) : Promise.resolve(null),
        billsApi.shops().catch(() => []),
      ])
      setMyBills(myData || [])
      setShops(Array.isArray(shopsData) ? shopsData : [])
      if (isAdmin) {
        setAdminBills(listData || [])
        setAnalytics(analyticsData)
        setStorageStatus(storageData)
      }
    } catch (err) {
      setError(formatApiError(err, 'Failed to load billing records'))
    } finally {
      setLoading(false)
    }
  }, [isAdmin, selectedMonth, categoryFilter, statusFilter])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 3500)
    return () => clearTimeout(timer)
  }, [feedback])

  const handleReceiptSelected = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError('')
    setFeedback('')
    setCompressingImage(true)

    try {
      const compressed = await prepareReceiptImage(file)
      const approxBytes = Math.round(((compressed.split(',')[1] || '').length * 3) / 4)
      const sizeKb = Math.max(1, Math.round(approxBytes / 1024))
      setReceiptImage(compressed)
      setReceiptSizeKb(sizeKb)
      setFeedback(`Receipt photo compressed to ${sizeKb} KB and ready to submit.`)
    } catch (err) {
      setError(formatApiError(err, 'Unable to process receipt image'))
    } finally {
      setCompressingImage(false)
    }
  }

  const clearUploadForm = () => {
    setBillDate(isoToDmy(today))
    setShopChoice(DEFAULT_SHOP_OPTIONS[0])
    setVendorName(DEFAULT_SHOP_OPTIONS[0])
    setCategory('GROCERIES')
    setCustomCategory('')
    setTotalAmount('')
    setItemsSummary('')
    setReceiptImage('')
    setReceiptSizeKb(0)
  }

  const handleSubmitBill = async (event) => {
    event.preventDefault()
    setError('')
    setFeedback('')

    if (!receiptImage) {
      setError('Receipt photo is mandatory. Please upload a receipt image before submitting.')
      return
    }

    if (category === 'OTHER' && !customCategory.trim()) {
      setError('Please enter a specific category name when selecting Other.')
      return
    }

    const isoBillDate = dmyToIso(billDate)
    if (!isoBillDate) {
      setError('Enter Bill Date in DD/MM/YYYY format (e.g., 13/12/2026).')
      return
    }

    const parsedAmount = Number.parseFloat(totalAmount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid total bill amount greater than 0.')
      return
    }

    setSubmitting(true)
    try {
      await billsApi.create({
        billDate: isoBillDate,
        vendorName: vendorName.trim(),
        category,
        customCategory: category === 'OTHER' ? customCategory.trim() : null,
        totalAmount: parsedAmount,
        itemsSummary: itemsSummary.trim() || null,
        ocrRawText: null,
        receiptImage,
      })
      clearUploadForm()
      setFeedback('Bill submitted for admin verification.')
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Failed to submit bill'))
    } finally {
      setSubmitting(false)
    }
  }

  const openInspectModal = (bill) => {
    setInspectBill(bill)
    setAdminNotes(bill.adminNotes || '')
    setReviewError('')
  }

  const handleReviewSubmit = async (nextStatus) => {
    if (!inspectBill) return
    setReviewBusy(true)
    setReviewError('')
    try {
      await billsApi.review(inspectBill.id, {
        status: nextStatus,
        adminNotes: adminNotes.trim() || null,
      })
      const verifiedVendor = inspectBill.vendorName?.trim() || ''
      setInspectBill(null)
      setFeedback(`Bill from ${verifiedVendor} marked as ${nextStatus.toLowerCase()}.`)
      if (
        nextStatus === 'VERIFIED' &&
        verifiedVendor &&
        !shops.some((s) => s.name.toLowerCase() === verifiedVendor.toLowerCase())
      ) {
        setSuggestShopName(verifiedVendor)
      }
      await loadData()
    } catch (err) {
      setReviewError(formatApiError(err, 'Unable to update bill review status'))
    } finally {
      setReviewBusy(false)
    }
  }

  const handleExportCsv = () => {
    const rows = isAdmin ? adminBills : myBills
    if (!rows.length) return

    const verifiedRows = rows.filter((r) => r.status === 'VERIFIED')
    const unverifiedRows = rows.filter((r) => r.status !== 'VERIFIED')
    const verifiedTotal = verifiedRows.reduce((sum, r) => sum + Number(r.totalAmount || 0), 0)
    const unverifiedTotal = unverifiedRows.reduce((sum, r) => sum + Number(r.totalAmount || 0), 0)

    const headers = ['Time', 'Date', 'Shop Name', 'Category', 'Amount (INR)', 'Status']
    const formatRow = (r) =>
      [
        escapeCsvCell(formatCsvTime(r.createdAt)),
        formatDmyDate(r.billDate),
        escapeCsvCell(r.vendorName),
        escapeCsvCell(r.category === 'OTHER' && r.customCategory ? r.customCategory : categoryLabel(r.category)),
        Number(r.totalAmount || 0).toFixed(2),
        r.status,
      ].join(',')

    const csvLines = [
      `Anbin Illam Billing Ledger - ${selectedMonth || 'All Months'}`,
      '',
      'VERIFIED BILLS',
      headers.join(','),
      ...(verifiedRows.length
        ? verifiedRows.map(formatRow)
        : ['No verified bills']),
      ['', '', '', 'Verified Bills Total', verifiedTotal.toFixed(2), 'VERIFIED'].join(','),
      '',
      'UNVERIFIED BILLS (PENDING / REJECTED)',
      headers.join(','),
      ...(unverifiedRows.length
        ? unverifiedRows.map(formatRow)
        : ['No unverified bills']),
      ['', '', '', 'Unverified Bills Total', unverifiedTotal.toFixed(2), 'UNVERIFIED'].join(','),
    ]

    const blob = new Blob([`\uFEFF${csvLines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `anbin-illam-bills-${selectedMonth || 'all'}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const openCleanupModal = () => {
    const endDate = new Date()
    endDate.setMonth(endDate.getMonth() - 1)
    const startDate = new Date(endDate)
    startDate.setMonth(startDate.getMonth() - 1)
    setCleanupFrom(startDate.toISOString().slice(0, 10))
    setCleanupTo(endDate.toISOString().slice(0, 10))
    setCleanupMode('RECEIPTS')
    setCleanupConfirmed(false)
    setCleanupModalOpen(true)
  }

  const applyCleanupPreset = (monthsAgo) => {
    const end = new Date()
    end.setMonth(end.getMonth() - monthsAgo)
    const start = new Date(end)
    start.setMonth(start.getMonth() - 1)
    setCleanupFrom(start.toISOString().slice(0, 10))
    setCleanupTo(end.toISOString().slice(0, 10))
    setCleanupConfirmed(false)
  }

  const shopOptions = useMemo(() => {
    if (shops.length > 0) {
      return shops.map((s) => s.name)
    }
    return DEFAULT_SHOP_OPTIONS
  }, [shops])

  const handleAddShop = async (event) => {
    event.preventDefault()
    const trimmed = newShopName.trim()
    if (!trimmed) return
    setShopBusy(true)
    setError('')
    try {
      await billsApi.addShop(trimmed)
      setNewShopName('')
      setFeedback(`Added shop "${trimmed}".`)
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to add shop'))
    } finally {
      setShopBusy(false)
    }
  }

  const handleDeleteShop = async (shop) => {
    setShopBusy(true)
    setError('')
    try {
      await billsApi.deleteShop(shop.id)
      setFeedback(`Removed shop "${shop.name}".`)
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to remove shop'))
    } finally {
      setShopBusy(false)
    }
  }

  const handleCleanupSubmit = async (event) => {
    event.preventDefault()
    if (!cleanupFrom || !cleanupTo) {
      setError('Select both start date and end date.')
      return
    }
    if (cleanupFrom > cleanupTo) {
      setError('Start date cannot be after end date.')
      return
    }
    if (!cleanupConfirmed) {
      setError('Confirm permission checkbox before deleting data.')
      return
    }
    setCleanupBusy(true)
    setError('')
    setFeedback('')
    try {
      const result = await billsApi.cleanupRange({
        fromDate: cleanupFrom,
        toDate: cleanupTo,
        mode: cleanupMode,
      })
      const count = result?.affectedCount ?? 0
      const label = cleanupMode === 'BILLS' ? 'bill record(s)' : 'receipt photo(s)'
      setCleanupModalOpen(false)
      setFeedback(`Deleted ${count} ${label} from ${cleanupFrom} to ${cleanupTo}.`)
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to clean up database storage'))
    } finally {
      setCleanupBusy(false)
    }
  }

  const billsByDate = useMemo(() => {
    const map = new Map()
    const sorted = [...adminBills].sort((a, b) => a.billDate.localeCompare(b.billDate))
    for (const bill of sorted) {
      const key = bill.billDate || 'Unknown'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(bill)
    }
    return Array.from(map.entries())
  }, [adminBills])

  const kpiItems = useMemo(() => {
    if (!isAdmin) return []
    const monthlySpend = analytics?.verifiedTotal ?? analytics?.monthTotal ?? 0
    return [
      {
        label: "Today's Spend",
        value: formatInr(analytics?.todayTotal ?? 0),
        meta: formatDmyDate(today),
        badge: <Badge tone="cooking">Today</Badge>,
      },
      {
        label: 'Monthly Verified',
        value: formatInr(monthlySpend),
        meta: `Month ${selectedMonth}`,
        badge: <Badge tone="info">Month</Badge>,
      },
      {
        label: 'Pending Review',
        value: analytics?.pendingCount ?? 0,
        meta: 'Awaiting admin check',
        badge: <Badge tone="warning">Queue</Badge>,
      },
      {
        label: 'Verified Bills',
        value: analytics?.verifiedCount ?? 0,
        meta: `${analytics?.rejectedCount ?? 0} rejected`,
        badge: <Badge tone="success">Verified</Badge>,
      },
    ]
  }, [isAdmin, analytics, today, selectedMonth])

  const categoryBreakdown = analytics?.categories || []
  const dailyTotals = analytics?.dailyTotals || []
  const maxDailySpend = useMemo(
    () => Math.max(1, ...dailyTotals.map((d) => Number(d.totalAmount || 0))),
    [dailyTotals]
  )

  const donutSegments = useMemo(() => {
    const total = categoryBreakdown.reduce((acc, item) => acc + Number(item.totalAmount || 0), 0)
    if (total <= 0) return []
    let cumulative = 0
    return categoryBreakdown
      .filter((item) => Number(item.totalAmount || 0) > 0)
      .map((item) => {
        const pct = (Number(item.totalAmount) / total) * 100
        const start = cumulative
        cumulative += pct
        return {
          ...item,
          pct,
          start,
          color: CATEGORY_COLORS[item.category] || '#be1e1e',
        }
      })
  }, [categoryBreakdown])

  const donutGradient = useMemo(() => {
    if (donutSegments.length === 0) {
      return 'conic-gradient(var(--color-bg-subtle) 0% 100%)'
    }
    const stops = donutSegments.map(
      (seg) => `${seg.color} ${seg.start.toFixed(2)}% ${(seg.start + seg.pct).toFixed(2)}%`
    )
    return `conic-gradient(${stops.join(', ')})`
  }, [donutSegments])

  return (
    <div className="stack-lg">
      <div className="print-only print-report-header">
        <h1>Anbin Illam — Monthly Expense &amp; Billing Report</h1>
        <p>
          Period: {selectedMonth} · Generated {formatDmyDate(today)}
        </p>
      </div>

      {isAdmin && billsByDate.length > 0 && (
        <div className="print-only bill-print-report">
          {billsByDate.map(([date, bills]) => {
            const dayVerified = bills
              .filter((b) => b.status === 'VERIFIED')
              .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
            const dayUnverified = bills
              .filter((b) => b.status !== 'VERIFIED')
              .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
            return (
              <section key={date} className="bill-print-day">
                <div className="bill-print-day-head">
                  <strong>{formatDmyDate(date)}</strong>
                  <span>
                    Verified: {formatInr(dayVerified)} · Unverified: {formatInr(dayUnverified)}
                  </span>
                </div>
                <div className="bill-print-grid">
                  {bills.map((b) => (
                    <div key={b.id} className="bill-print-item">
                      {b.receiptImage && (
                        <img
                          src={b.receiptImage}
                          alt={`Receipt ${b.vendorName}`}
                          className="bill-print-photo"
                        />
                      )}
                      <div className="bill-print-meta">
                        <strong>{b.vendorName}</strong>
                        <span>{categoryLabel(b.category)}</span>
                        <span>
                          {formatCsvTime(b.createdAt)} · {formatInr(b.totalAmount)} ({b.status})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Billing &amp; Expense Analytics</h1>
          <p className="page-subtitle">
            Upload compressed receipt photos, verify bills, and track hostel expenses
          </p>
        </div>
        {isAdmin && (
          <div className="row-wrap">
            <InputField
              name="month"
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select billing month"
            />
            <Button
              variant="secondary"
              onClick={handleExportCsv}
              disabled={adminBills.length === 0}
            >
              <Icon name="download" size={16} />
              <span>Export CSV</span>
            </Button>
            <Button variant="primary" onClick={() => window.print()}>
              <Icon name="printer" size={16} />
              <span>Print Report</span>
            </Button>
            <Button variant="secondary" onClick={() => setShopsModalOpen(true)}>
              <span>Manage Shops</span>
            </Button>
            <Button variant="secondary" onClick={openCleanupModal}>
              <span>Manage Storage</span>
            </Button>
          </div>
        )}
      </div>

      {isAdmin && storageStatus?.alertTriggered && (
        <div
          role="button"
          tabIndex={0}
          onClick={openCleanupModal}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') openCleanupModal()
          }}
          style={{ cursor: 'pointer' }}
        >
          <Alert tone="error">
            <strong>Storage Alert ({storageStatus.usedMb} MB / {storageStatus.limitMb} MB):</strong>{' '}
            Supabase database crossed {storageStatus.alertThresholdMb} MB. No data will be deleted without your permission.{' '}
            <span style={{ textDecoration: 'underline', fontWeight: 700 }}>
              Click here to choose a date range and clean up
            </span>
          </Alert>
        </div>
      )}
      {isAdmin && storageStatus && !storageStatus.alertTriggered && (
        <div className="no-print" style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
          Supabase storage: {storageStatus.usedMb} MB / {storageStatus.limitMb} MB (alert at {storageStatus.alertThresholdMb} MB). Nothing is deleted automatically without Admin permission.
        </div>
      )}

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {isAdmin && <KpiStrip items={kpiItems} />}

      {isAdmin && (
        <div className="grid-two-col">
          <Card
            title="Category Breakdown"
            subtitle={`Verified spend distribution (${selectedMonth})`}
            icon="receipt"
          >
            {categoryBreakdown.length === 0 ? (
              <EmptyState
                illustration="empty-plate"
                title="No verified expenses yet"
                description="Verified bills for this month will appear in the category chart."
              />
            ) : (
              <div className="bill-category-layout">
                <div className="bill-donut-wrap">
                  <div className="bill-donut-ring" style={{ background: donutGradient }}>
                    <div className="bill-donut-hole">
                      <span className="bill-donut-label">Verified</span>
                      <strong className="bill-donut-total">
                        {formatInr(analytics?.verifiedTotal ?? analytics?.monthTotal ?? 0)}
                      </strong>
                    </div>
                  </div>
                </div>
                <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                  {categoryBreakdown.map((item) => {
                    const color = CATEGORY_COLORS[item.category] || '#be1e1e'
                    const pct = Number(item.percentage || 0)
                    return (
                      <div key={item.category} className="bill-cat-row">
                        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: '0.5rem' }}>
                          <span className="row-wrap" style={{ gap: '0.4rem', fontSize: 'var(--text-xs)', fontWeight: 700 }}>
                            <span className="bill-cat-dot" style={{ backgroundColor: color }} />
                            <span>{item.label || categoryLabel(item.category)}</span>
                          </span>
                          <span className="tabular-nums" style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>
                            {formatInr(item.totalAmount)} ({pct.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="bill-bar-track">
                          <div
                            className="bill-bar-fill"
                            style={{
                              width: `${Math.min(100, Math.max(pct, Number(item.totalAmount) > 0 ? 4 : 0))}%`,
                              backgroundColor: color,
                            }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card
            title="Daily Spending Trend"
            subtitle={`Daily verified spend across ${selectedMonth}`}
            icon="calendar"
          >
            {dailyTotals.length === 0 ? (
              <EmptyState
                illustration="empty-plate"
                title="No daily spending data"
                description="Daily spending bars appear once bills are verified for this month."
              />
            ) : (
              <div className="bill-daily-chart" role="img" aria-label="Daily spending bar chart">
                {dailyTotals.map((day) => {
                  const amount = Number(day.totalAmount || 0)
                  const heightPct = Math.max(6, Math.round((amount / maxDailySpend) * 100))
                  const dayNum = String(day.date || '').slice(-2)
                  return (
                    <div
                      key={day.date}
                      className="bill-daily-col"
                      title={`${formatDmyDate(day.date)}: ${formatInr(amount)} (${day.count} bill${day.count === 1 ? '' : 's'})`}
                    >
                      <span className="bill-daily-value tabular-nums">
                        {amount >= 1000 ? `${(amount / 1000).toFixed(1)}k` : Math.round(amount)}
                      </span>
                      <div className="bill-daily-track">
                        <div className="bill-daily-bar" style={{ height: `${heightPct}%` }} />
                      </div>
                      <span className="bill-daily-label">{dayNum}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      <Card
        title="Upload Receipt Photo"
        subtitle="Take or upload a receipt photo (auto-compressed to KB with clear quality). Receipt photo is mandatory."
        icon="receipt"
        className="no-print"
      >
        <form className="stack-md" onSubmit={handleSubmitBill}>
          <div className="bill-upload-strip">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptSelected}
              style={{ display: 'none' }}
              aria-label="Upload or capture receipt image"
            />
            <div className="row-wrap" style={{ gap: '0.65rem' }}>
              <Button
                type="button"
                variant="secondary"
                disabled={compressingImage || submitting}
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="receipt" size={16} />
                <span>{receiptImage ? 'Change Receipt Photo' : 'Upload Receipt Photo *'}</span>
              </Button>
              {receiptImage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={compressingImage || submitting}
                  onClick={clearUploadForm}
                >
                  Clear
                </Button>
              )}
            </div>
            {compressingImage && (
              <div className="row-wrap" style={{ gap: '0.5rem', fontSize: 'var(--text-xs)', color: 'var(--color-primary-text)', fontWeight: 700 }}>
                <span className="spinner" aria-hidden="true" />
                <span>Compressing receipt image...</span>
              </div>
            )}
          </div>

          {receiptImage && (
            <div className="bill-preview-row">
              <img src={receiptImage} alt="Uploaded receipt preview" className="bill-preview-thumb" />
              <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                  Receipt attached ({receiptSizeKb} KB)
                </div>
                <div className="field-hint">
                  Compressed cleanly to save database space while keeping text sharp. Fill category, shop name, date, and amount below.
                </div>
              </div>
            </div>
          )}

          <div className="grid-two-col">
            <div className="stack-sm">
              <SelectField
                label="Category *"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              >
                {BILL_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </SelectField>
              {category === 'OTHER' && (
                <InputField
                  label="Specify Category *"
                  name="customCategory"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="e.g., Cleaning Supplies, Vessels, Repair, Festival..."
                  maxLength={120}
                  required
                />
              )}
            </div>
            <div className="stack-sm">
              <SelectField
                label="Shop Name *"
                name="shopChoice"
                value={shopChoice}
                onChange={(e) => {
                  const next = e.target.value
                  setShopChoice(next)
                  setVendorName(next === 'OTHER' ? '' : next)
                }}
                required
              >
                {shopOptions.map((shop) => (
                  <option key={shop} value={shop}>
                    {shop}
                  </option>
                ))}
                <option value="OTHER">Other (Enter shop name)</option>
              </SelectField>
              {shopChoice === 'OTHER' && (
                <InputField
                  label="Custom Shop Name *"
                  name="vendorName"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Enter shop name"
                  maxLength={160}
                  required
                />
              )}
            </div>
          </div>

          <div className="grid-two-col">
            <div className="grid-two-col" style={{ gap: 'var(--space-3)' }}>
              <InputField
                label="Bill Date (DD/MM/YYYY) *"
                name="billDate"
                type="text"
                inputMode="numeric"
                placeholder="DD/MM/YYYY"
                maxLength={10}
                value={billDate}
                onChange={(e) => setBillDate(e.target.value)}
                required
              />
              <InputField
                label="Total Amount (₹) *"
                name="totalAmount"
                type="number"
                step="0.01"
                min="0.01"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
            <TextareaField
              label="Items Summary (Optional)"
              name="itemsSummary"
              value={itemsSummary}
              onChange={(e) => setItemsSummary(e.target.value)}
              placeholder="Key items purchased (e.g., Tomatoes 5kg, Onions 10kg, Atta 10kg)..."
              rows={2}
            />
          </div>

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <Button type="submit" disabled={submitting || compressingImage}>
              {submitting ? 'Submitting...' : 'Submit Bill for Review'}
            </Button>
          </div>
        </form>
      </Card>

      {isAdmin && (
        <Card
          title={`Bill Verification Queue (${adminBills.length})`}
          subtitle={`Month ${selectedMonth}`}
          icon="receipt"
          actions={
            <div className="row-wrap no-print">
              <SelectField
                label="Category"
                name="categoryFilter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">All Categories</option>
                {BILL_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Status"
                name="statusFilter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="PENDING_REVIEW">Pending Review</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
              </SelectField>
            </div>
          }
          noPadding
        >
          {loading ? (
            <div style={{ padding: '0 1.25rem' }}>
              <LoadingSpinner label="Loading bills..." />
            </div>
          ) : (
            <>
              <div className="mobile-only no-print" style={{ padding: '0.85rem' }}>
                {adminBills.length === 0 ? (
                  <EmptyState
                    illustration="empty-plate"
                    title="No bills match the current filter"
                  />
                ) : (
                  <div className="mobile-feed-list">
                    {adminBills.map((b) => (
                      <div key={b.id} className="mobile-feed-card">
                        <div className="mobile-feed-head">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                              {b.vendorName}
                            </div>
                            <div className="mobile-feed-meta">
                              {formatDmyDate(b.billDate)} · {b.uploadedByName || 'Member'}
                            </div>
                          </div>
                          {billStatusBadge(b.status)}
                        </div>
                        <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: '0.6rem' }}>
                          <Badge tone="neutral">{categoryLabel(b.category)}</Badge>
                          <strong className="tabular-nums" style={{ fontSize: 'var(--text-base)' }}>
                            {formatInr(b.totalAmount)}
                          </strong>
                        </div>
                        {b.itemsSummary && (
                          <div className="mobile-feed-meta" style={{ marginTop: '0.45rem' }}>
                            {b.itemsSummary}
                          </div>
                        )}
                        <div className="mobile-feed-actions">
                          <Button variant="secondary" size="sm" onClick={() => openInspectModal(b)}>
                            {b.status === 'PENDING_REVIEW' ? 'Inspect & Review' : 'View Details'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="desktop-only">
                <DataTable
                  rowKey={(b) => b.id}
                  rows={adminBills}
                  emptyIllustration="empty-plate"
                  emptyTitle="No bills match the current filter"
                  columns={[
                    {
                      key: 'billDate',
                      header: 'Date',
                      render: (b) => formatDmyDate(b.billDate),
                    },
                    {
                      key: 'vendorName',
                      header: 'Vendor',
                      render: (b) => (
                        <div>
                          <div style={{ fontWeight: 600 }}>{b.vendorName}</div>
                          {b.itemsSummary && (
                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                              {b.itemsSummary.slice(0, 70)}
                              {b.itemsSummary.length > 70 ? '...' : ''}
                            </div>
                          )}
                        </div>
                      ),
                    },
                    {
                      key: 'category',
                      header: 'Category',
                      render: (b) => <Badge tone="neutral">{categoryLabel(b.category)}</Badge>,
                    },
                    {
                      key: 'uploadedByName',
                      header: 'Uploaded By',
                      render: (b) => b.uploadedByName || '—',
                    },
                    {
                      key: 'totalAmount',
                      header: 'Amount',
                      align: 'right',
                      render: (b) => (
                        <strong className="tabular-nums">{formatInr(b.totalAmount)}</strong>
                      ),
                    },
                    {
                      key: 'status',
                      header: 'Status',
                      render: (b) => billStatusBadge(b.status),
                    },
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (b) => (
                        <Button
                          variant={b.status === 'PENDING_REVIEW' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => openInspectModal(b)}
                        >
                          {b.status === 'PENDING_REVIEW' ? 'Review' : 'View'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            </>
          )}
        </Card>
      )}

      <Card
        title={`My Uploaded Bills (${myBills.length})`}
        subtitle="Track verification status and admin notes for your submitted receipts"
        icon="receipt"
        className="no-print"
        noPadding
      >
        {loading ? (
          <div style={{ padding: '0 1.25rem' }}>
            <LoadingSpinner label="Loading your bills..." />
          </div>
        ) : (
          <>
            <div className="mobile-only" style={{ padding: '0.85rem' }}>
              {myBills.length === 0 ? (
                <EmptyState
                  illustration="empty-plate"
                  title="No bills uploaded yet"
                  description="Use Scan & Upload Receipt above to submit your first grocery or utility bill."
                />
              ) : (
                <div className="mobile-feed-list">
                  {myBills.map((b) => (
                    <div key={b.id} className="mobile-feed-card">
                      <div className="mobile-feed-head">
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 'var(--text-base)' }}>
                            {b.vendorName}
                          </div>
                          <div className="mobile-feed-meta">{formatDmyDate(b.billDate)}</div>
                        </div>
                        {billStatusBadge(b.status)}
                      </div>
                      <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: '0.6rem' }}>
                        <Badge tone="neutral">{categoryLabel(b.category)}</Badge>
                        <strong className="tabular-nums">{formatInr(b.totalAmount)}</strong>
                      </div>
                      {b.adminNotes && (
                        <div className="mobile-feed-meta" style={{ marginTop: '0.45rem' }}>
                          Admin note: {b.adminNotes}
                        </div>
                      )}
                      <div className="mobile-feed-actions">
                        <Button variant="secondary" size="sm" onClick={() => openInspectModal(b)}>
                          View Receipt
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="desktop-only">
              <DataTable
                rowKey={(b) => b.id}
                rows={myBills}
                emptyIllustration="empty-plate"
                emptyTitle="No bills uploaded yet"
                emptyDescription="Use Scan & Upload Receipt above to submit your first grocery or utility bill."
                columns={[
                  {
                    key: 'billDate',
                    header: 'Date',
                    render: (b) => formatDmyDate(b.billDate),
                  },
                  {
                    key: 'vendorName',
                    header: 'Vendor',
                    render: (b) => <span style={{ fontWeight: 600 }}>{b.vendorName}</span>,
                  },
                  {
                    key: 'category',
                    header: 'Category',
                    render: (b) => <Badge tone="neutral">{categoryLabel(b.category)}</Badge>,
                  },
                  {
                    key: 'totalAmount',
                    header: 'Amount',
                    align: 'right',
                    render: (b) => (
                      <strong className="tabular-nums">{formatInr(b.totalAmount)}</strong>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (b) => billStatusBadge(b.status),
                  },
                  {
                    key: 'adminNotes',
                    header: 'Admin Notes',
                    render: (b) => b.adminNotes || '—',
                  },
                  {
                    key: 'actions',
                    header: 'Receipt',
                    render: (b) => (
                      <Button variant="secondary" size="sm" onClick={() => openInspectModal(b)}>
                        View
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          </>
        )}
      </Card>

      <Modal
        open={Boolean(inspectBill)}
        title={inspectBill ? `${inspectBill.vendorName} · ${formatInr(inspectBill.totalAmount)}` : 'Bill Details'}
        onClose={() => setInspectBill(null)}
        panelClassName="modal-panel-wide"
        footer={
          isAdmin && inspectBill ? (
            <>
              <Button variant="secondary" onClick={() => setInspectBill(null)} disabled={reviewBusy}>
                Close
              </Button>
              <Button
                variant="danger"
                onClick={() => handleReviewSubmit('REJECTED')}
                disabled={reviewBusy}
              >
                Reject
              </Button>
              <Button
                variant="primary"
                onClick={() => handleReviewSubmit('VERIFIED')}
                disabled={reviewBusy}
              >
                {reviewBusy ? 'Saving...' : 'Verify Bill'}
              </Button>
            </>
          ) : (
            <Button onClick={() => setInspectBill(null)}>Close</Button>
          )
        }
      >
        {inspectBill && (
          <div className="stack-md">
            <Alert tone="error">{reviewError}</Alert>
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <div className="row-wrap" style={{ gap: '0.5rem' }}>
                <Badge tone="neutral">{categoryLabel(inspectBill.category)}</Badge>
                {billStatusBadge(inspectBill.status)}
              </div>
              <span className="field-hint">
                Bill Date: {formatDmyDate(inspectBill.billDate)}
                {inspectBill.createdAt ? ` · Uploaded ${formatTimestamp(inspectBill.createdAt)}` : ''}
              </span>
            </div>

            {inspectBill.itemsSummary && (
              <div className="manual-day-card">
                <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>Items Summary</div>
                <div style={{ fontSize: 'var(--text-sm)', whiteSpace: 'pre-wrap' }}>
                  {inspectBill.itemsSummary}
                </div>
              </div>
            )}

            {inspectBill.receiptImage ? (
              <div className="bill-modal-image-wrap">
                <img
                  src={inspectBill.receiptImage}
                  alt={`Receipt from ${inspectBill.vendorName}`}
                  className="bill-modal-image"
                />
              </div>
            ) : (
              <div className="manual-day-card">
                <span className="field-hint">No receipt photo attached to this bill.</span>
              </div>
            )}

            {inspectBill.ocrRawText && (
              <div className="stack-sm">
                <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>Extracted OCR Text</div>
                <pre className="bill-ocr-raw">{inspectBill.ocrRawText}</pre>
              </div>
            )}

            {isAdmin ? (
              <TextareaField
                label="Admin Review Notes (Optional)"
                name="adminNotes"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Add verification note or reason for rejection..."
                maxLength={500}
                rows={2}
              />
            ) : (
              inspectBill.adminNotes && (
                <div className="manual-day-card">
                  <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>Admin Note</div>
                  <div style={{ fontSize: 'var(--text-sm)' }}>{inspectBill.adminNotes}</div>
                </div>
              )
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={cleanupModalOpen}
        title="Manage Supabase Database Storage"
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
              form="storage-cleanup-form"
              variant="danger"
              disabled={cleanupBusy || !cleanupConfirmed}
            >
              {cleanupBusy ? 'Deleting...' : 'Delete Selected Data'}
            </Button>
          </>
        }
      >
        <form id="storage-cleanup-form" className="stack-md" onSubmit={handleCleanupSubmit}>
          <Alert tone={storageStatus?.alertTriggered ? 'error' : 'info'}>
            Current usage: <strong>{storageStatus?.usedMb ?? 0} MB</strong> / {storageStatus?.limitMb ?? 500} MB
            {' '}(alert at {storageStatus?.alertThresholdMb ?? 450} MB). Nothing is deleted automatically without your permission.
          </Alert>

          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            <Button type="button" variant="secondary" size="sm" onClick={() => applyCleanupPreset(1)}>
              Older than 1 Month
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => applyCleanupPreset(2)}>
              Older than 2 Months
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => applyCleanupPreset(3)}>
              Older than 3 Months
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

          <SelectField
            label="What to delete *"
            name="cleanupMode"
            value={cleanupMode}
            onChange={(e) => setCleanupMode(e.target.value)}
            required
          >
            <option value="RECEIPTS">Receipt photos only (keep bill records &amp; totals)</option>
            <option value="BILLS">Full bill records + receipt photos in selected date range</option>
          </SelectField>

          <label className="row-wrap" style={{ fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={cleanupConfirmed}
              onChange={(e) => setCleanupConfirmed(e.target.checked)}
            />
            <span>
              I approve permanently deleting the selected data ({cleanupFrom || '—'} to {cleanupTo || '—'}) from Supabase.
            </span>
          </label>
        </form>
      </Modal>

      <Modal
        open={shopsModalOpen}
        title="Manage Registered Shops"
        onClose={() => !shopBusy && setShopsModalOpen(false)}
        footer={
          <Button variant="secondary" onClick={() => setShopsModalOpen(false)} disabled={shopBusy}>
            Close
          </Button>
        }
      >
        <div className="stack-md">
          <form className="row-wrap" onSubmit={handleAddShop} style={{ alignItems: 'flex-end', gap: '0.5rem' }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <InputField
                label="New Shop Name"
                name="newShopName"
                value={newShopName}
                onChange={(e) => setNewShopName(e.target.value)}
                placeholder="e.g., Sri Murugan Supermarket"
                maxLength={160}
                required
              />
            </div>
            <Button type="submit" disabled={shopBusy || !newShopName.trim()}>
              {shopBusy ? 'Adding...' : 'Add Shop'}
            </Button>
          </form>

          {shops.length === 0 ? (
            <div className="field-hint">
              No custom shops registered yet. Placeholder options appear until you add your shops here.
            </div>
          ) : (
            <div className="stack-sm">
              {shops.map((shop) => (
                <div key={shop.id} className="duty-person-row">
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{shop.name}</span>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={shopBusy}
                    onClick={() => handleDeleteShop(shop)}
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
        open={Boolean(suggestShopName)}
        title="Add Shop to Dropdown?"
        onClose={() => !shopBusy && setSuggestShopName('')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSuggestShopName('')} disabled={shopBusy}>
              Skip
            </Button>
            <Button
              variant="primary"
              disabled={shopBusy}
              onClick={async () => {
                setShopBusy(true)
                try {
                  await billsApi.addShop(suggestShopName)
                  setFeedback(`Added "${suggestShopName}" to the Shop dropdown.`)
                  setSuggestShopName('')
                  await loadData()
                } catch (err) {
                  setError(formatApiError(err, 'Unable to add shop'))
                } finally {
                  setShopBusy(false)
                }
              }}
            >
              {shopBusy ? 'Adding...' : 'Add to Dropdown'}
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
          Add <strong>{suggestShopName}</strong> to the Billing Shop dropdown so members can select it easily next time?
        </p>
      </Modal>
    </div>
  )
}
