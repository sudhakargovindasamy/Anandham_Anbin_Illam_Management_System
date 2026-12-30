import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card } from './Card'
import { DailySpendingChart } from './DailySpendingChart'
import { EmptyState } from './EmptyState'
import { billsApi } from '../services/api'
import { formatApiError } from '../services/apiClient'
import {
  CATEGORY_COLORS,
  categoryLabel,
  formatDmyDate,
  formatInr,
} from '../utils/billingHelpers'
import { formatCsvTime } from '../utils/billingHelpers'
import { todayIsoDate } from '../utils/date'
import { exportExpenseExcel } from '../utils/excelExport'

export function BillAnalyticsAndQueue({ selectedMonth, summary, exportTrigger, onSuccess, onError }) {
  const today = todayIsoDate()
  const [adminBills, setAdminBills] = useState([])
  const [analytics, setAnalytics] = useState(null)

  const loadData = useCallback(async () => {
    try {
      const [listData, analyticsData] = await Promise.all([
        billsApi.list({ month: selectedMonth || undefined }),
        billsApi.analytics(selectedMonth || undefined),
      ])
      setAdminBills(listData || [])
      setAnalytics(analyticsData)
    } catch (err) {
      onError?.(formatApiError(err, 'Failed to load expense analytics'))
    }
  }, [selectedMonth, onError])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleExportExcel = useCallback(async () => {
    try {
      await exportExpenseExcel({
        month: selectedMonth,
        summary,
        analytics,
        bills: adminBills,
      })
      onSuccess?.(`Exported structured Excel report: anbin-illam-expense-${selectedMonth || 'all'}.xlsx`)
    } catch (err) {
      onError?.(formatApiError(err, 'Failed to generate Excel report'))
    }
  }, [selectedMonth, summary, analytics, adminBills, onSuccess, onError])

  useEffect(() => {
    if (exportTrigger > 0) handleExportExcel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportTrigger])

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

  const categoryBreakdown = analytics?.categories || []
  const dailyTotals = analytics?.dailyTotals || []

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

      {billsByDate.length > 0 && (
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

      <div className="grid-two-col no-print">
        <Card
          title="Category Breakdown"
          subtitle={`Verified bill spend distribution (${selectedMonth})`}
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
          subtitle={`Interactive daily & cumulative spend across ${selectedMonth}`}
          icon="calendar"
        >
          <DailySpendingChart
            dailyTotals={dailyTotals}
            budgetAmount={Number(summary?.allocatedAmount || 0)}
          />
        </Card>
      </div>
    </div>
  )
}
