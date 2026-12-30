import { useId, useMemo, useState } from 'react'
import { EmptyState } from './EmptyState'
import { formatDmyDate, formatInr } from '../utils/billingHelpers'

function formatCompactInr(value) {
  const num = Number(value || 0)
  if (num === 0) return '₹0'
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`
  if (num >= 1000) {
    const k = num / 1000
    return `₹${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`
  }
  return `₹${Math.round(num)}`
}

function formatShortDay(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || ''
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

function niceCeiling(rawMax) {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 1000
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)))
  const normalized = rawMax / magnitude
  let step
  if (normalized <= 1.2) step = 1.2
  else if (normalized <= 2) step = 2
  else if (normalized <= 3) step = 3
  else if (normalized <= 5) step = 5
  else if (normalized <= 7.5) step = 7.5
  else step = 10
  return Math.ceil(step * magnitude)
}

function buildSmoothPath(points, baselineY) {
  if (points.length === 0) return { line: '', area: '' }
  if (points.length === 1) {
    const p = points[0]
    return {
      line: `M ${p.x} ${p.y}`,
      area: `M ${p.x} ${baselineY} L ${p.x} ${p.y} Z`,
    }
  }

  let line = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1]

    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = Math.min(baselineY, p1.y + (p2.y - p0.y) / 6)
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = Math.min(baselineY, p2.y - (p3.y - p1.y) / 6)

    line += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }

  const last = points[points.length - 1]
  const first = points[0]
  const area = `${line} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`
  return { line, area }
}

const THREE_D_PALETTES = [
  { frontTop: '#ef4444', frontBot: '#991b1b', top: '#fca5a5', side: '#7f1d1d' },
  { frontTop: '#f59e0b', frontBot: '#b45309', top: '#fcd34d', side: '#78350f' },
  { frontTop: '#14b8a6', frontBot: '#0f766e', top: '#5eead4', side: '#115e59' },
  { frontTop: '#3b82f6', frontBot: '#1d4ed8', top: '#93c5fd', side: '#1e3a8a' },
  { frontTop: '#8b5cf6', frontBot: '#6d28d9', top: '#c4b5fd', side: '#4c1d95' },
  { frontTop: '#ec4899', frontBot: '#be185d', top: '#f9a8d4', side: '#831843' },
]

export function DailySpendingChart({ dailyTotals = [], budgetAmount = 0 }) {
  const gradId = useId().replace(/:/g, '')
  const [mode, setMode] = useState('3d')
  const [activeIndex, setActiveIndex] = useState(null)

  const series = useMemo(() => {
    const sorted = [...dailyTotals].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    let running = 0
    return sorted.map((d) => {
      const amount = Number(d.totalAmount || 0)
      running += amount
      return {
        date: d.date,
        dayNum: String(d.date || '').slice(-2),
        shortDate: formatShortDay(d.date),
        amount,
        cumulative: running,
        count: Number(d.count || 0),
      }
    })
  }, [dailyTotals])

  const stats = useMemo(() => {
    if (series.length === 0) return null
    const total = series[series.length - 1].cumulative
    const peak = series.reduce((best, item) => (item.amount > best.amount ? item : best), series[0])
    const lowest = series.reduce((low, item) => (item.amount < low.amount ? item : low), series[0])
    const avg = total / series.length
    const totalBills = series.reduce((sum, item) => sum + item.count, 0)
    return { total, peak, lowest, avg, activeDays: series.length, totalBills }
  }, [series])

  if (series.length === 0) {
    return (
      <EmptyState
        illustration="empty-plate"
        title="No daily spending data"
        description="Daily spending trend appears once bills are verified for this month."
      />
    )
  }

  const isCumulative = mode === 'cumulative'
  const is3D = mode === '3d'
  const budget = Number(budgetAmount || 0)

  const VB_W = 540
  const VB_H = 235
  const PAD_L = 52
  const PAD_R = 24
  const PAD_T = 30
  const PAD_B = 34
  const plotW = VB_W - PAD_L - PAD_R
  const plotH = VB_H - PAD_T - PAD_B
  const baselineY = PAD_T + plotH

  const rawMax = isCumulative
    ? Math.max(stats.total, budget > 0 ? budget * 1.05 : 0)
    : Math.max(...series.map((d) => d.amount), stats.avg)
  const maxY = niceCeiling(rawMax)
  const tickCount = 4
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => (maxY / tickCount) * i)

  const points = series.map((item, idx) => {
    const val = isCumulative ? item.cumulative : item.amount
    const x = is3D
      ? PAD_L + ((idx + 0.5) / Math.max(1, series.length)) * plotW
      : series.length === 1
        ? PAD_L + plotW / 2
        : PAD_L + (idx / (series.length - 1)) * plotW
    const y = baselineY - (val / maxY) * plotH
    return { ...item, val, x, y }
  })

  const { line: linePath, area: areaPath } = buildSmoothPath(points, baselineY)

  const refValue = isCumulative ? (budget > 0 ? budget : null) : stats.avg
  const refY = refValue !== null ? baselineY - Math.min(1, refValue / maxY) * plotH : null
  const isOverBudget = budget > 0 && stats.total > budget
  const budgetUsedPct = budget > 0 ? Math.min(100, Math.round((stats.total / budget) * 100)) : 0

  const strokeColor = isCumulative
    ? isOverBudget
      ? '#be1e1e'
      : '#0f766e'
    : '#be1e1e'

  const hovered = activeIndex !== null && points[activeIndex] ? points[activeIndex] : null
  const barWidth = Math.max(10, Math.min(28, (plotW / Math.max(1, series.length)) * 0.42))
  const isoW = Math.max(14, Math.min(38, (plotW / Math.max(1, series.length)) * 0.56))
  const isoDepthX = Math.max(6, Math.min(12, isoW * 0.34))
  const isoDepthY = Math.max(5, Math.min(9, isoW * 0.25))

  const labelStep = series.length > 12 ? Math.ceil(series.length / 8) : series.length > 7 ? 2 : 1
  const tooltipLeftPct = hovered ? Math.min(78, Math.max(22, (hovered.x / VB_W) * 100)) : 50

  return (
    <div className="trend-chart-root">
      <div className="trend-chart-toolbar">
        <div className="trend-mini-stats">
          <div className="trend-mini-stat">
            <span className="trend-mini-label">Peak</span>
            <strong className="trend-mini-value tabular-nums">
              {formatCompactInr(stats.peak.amount)}
            </strong>
            <span className="trend-mini-sub">{stats.peak.shortDate}</span>
          </div>
          <div className="trend-mini-stat">
            <span className="trend-mini-label">Avg</span>
            <strong className="trend-mini-value tabular-nums">
              {formatCompactInr(stats.avg)}
            </strong>
            <span className="trend-mini-sub">{stats.activeDays}d</span>
          </div>
        </div>

        <div className="expense-view-tabs" role="tablist" aria-label="Trend chart mode">
          <button
            type="button"
            role="tab"
            aria-selected={is3D}
            className={`expense-view-tab ${is3D ? 'active' : ''}`}
            onClick={() => {
              setMode('3d')
              setActiveIndex(null)
            }}
          >
            3D Bars
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'daily'}
            className={`expense-view-tab ${mode === 'daily' ? 'active' : ''}`}
            onClick={() => {
              setMode('daily')
              setActiveIndex(null)
            }}
          >
            Line
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isCumulative}
            className={`expense-view-tab ${isCumulative ? 'active' : ''}`}
            onClick={() => {
              setMode('cumulative')
              setActiveIndex(null)
            }}
          >
            Cumulative
          </button>
        </div>
      </div>

      <div className="trend-svg-stage" onMouseLeave={() => setActiveIndex(null)}>
        {hovered && (
          <div
            className="trend-tooltip"
            style={{ left: `${tooltipLeftPct}%` }}
            role="status"
          >
            <div className="trend-tooltip-date">{formatDmyDate(hovered.date)}</div>
            <div className="trend-tooltip-row">
              <span>Day Spend</span>
              <strong className="tabular-nums">{formatInr(hovered.amount)}</strong>
            </div>
            <div className="trend-tooltip-row">
              <span>Running Total</span>
              <strong className="tabular-nums">{formatInr(hovered.cumulative)}</strong>
            </div>
            <div className="trend-tooltip-meta">
              {hovered.count} {hovered.count === 1 ? 'bill' : 'bills'}
              {stats.total > 0 ? ` · ${Math.round((hovered.amount / stats.total) * 100)}% of spend` : ''}
            </div>
          </div>
        )}

        <svg
          className="trend-svg"
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          role="img"
          aria-label={
            is3D
              ? '3D daily spending bar chart'
              : isCumulative
                ? 'Cumulative monthly spending trend chart'
                : 'Daily spending line chart'
          }
        >
          <defs>
            <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.34" />
              <stop offset="85%" stopColor={strokeColor} stopOpacity="0.05" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`bar-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.04" />
            </linearGradient>
            {THREE_D_PALETTES.map((pal, i) => (
              <linearGradient key={i} id={`iso-${gradId}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={pal.frontTop} />
                <stop offset="100%" stopColor={pal.frontBot} />
              </linearGradient>
            ))}
          </defs>

          {/* 3D Perspective Floor Plane */}
          {is3D && (
            <polygon
              points={`${PAD_L - 6},${baselineY} ${PAD_L - 6 + isoDepthX},${baselineY - isoDepthY} ${VB_W - PAD_R + isoDepthX},${baselineY - isoDepthY} ${VB_W - PAD_R},${baselineY}`}
              className="trend-3d-floor"
            />
          )}

          {/* Horizontal Gridlines & Y-Axis Ticks */}
          {yTicks.map((tick) => {
            const y = baselineY - (tick / maxY) * plotH
            return (
              <g key={tick}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={VB_W - PAD_R}
                  y2={y}
                  className={tick === 0 ? 'trend-axis-base' : 'trend-grid-line'}
                />
                <text x={PAD_L - 8} y={y + 4} textAnchor="end" className="trend-axis-label">
                  {formatCompactInr(tick)}
                </text>
              </g>
            )
          })}

          {/* Reference Line (Daily Average or Monthly Budget) */}
          {refY !== null && (
            <g>
              <line
                x1={PAD_L}
                y1={refY}
                x2={VB_W - PAD_R}
                y2={refY}
                className="trend-ref-line"
                stroke={isCumulative ? '#d97706' : '#0f766e'}
              />
              <text
                x={VB_W - PAD_R}
                y={Math.max(PAD_T - 10, refY - 5)}
                textAnchor="end"
                className="trend-ref-label"
                fill={isCumulative ? '#b45309' : '#0f766e'}
              >
                {isCumulative
                  ? `Budget ${formatCompactInr(budget)}`
                  : `Avg ${formatCompactInr(stats.avg)}`}
              </text>
            </g>
          )}

          {/* 3D Isometric Extruded Bars */}
          {is3D &&
            points.map((p, idx) => {
              const palIdx = idx % THREE_D_PALETTES.length
              const pal = THREE_D_PALETTES[palIdx]
              const isActive = activeIndex === idx
              const dimmed = activeIndex !== null && !isActive
              const lift = isActive ? 5 : 0
              const x0 = p.x - isoW / 2
              const x1 = p.x + isoW / 2
              const yTop = Math.max(PAD_T - 12, p.y - lift)
              const h = Math.max(4, baselineY - yTop)
              const showLabel = idx % labelStep === 0 || idx === points.length - 1

              return (
                <g
                  key={`3d-${p.date}`}
                  className="trend-3d-group"
                  style={{ opacity: dimmed ? 0.38 : 1 }}
                >
                  {/* Ground Contact Shadow */}
                  <ellipse
                    cx={p.x + isoDepthX * 0.4}
                    cy={baselineY + 1}
                    rx={isoW * 0.56}
                    ry={3.2}
                    fill="#000000"
                    fillOpacity={isActive ? 0.24 : 0.12}
                  />
                  {/* Front Face */}
                  <rect
                    x={x0}
                    y={yTop}
                    width={isoW}
                    height={h}
                    rx={1.5}
                    fill={`url(#iso-${gradId}-${palIdx})`}
                  />
                  {/* Top Beveled Face */}
                  <polygon
                    points={`${x0},${yTop} ${x0 + isoDepthX},${yTop - isoDepthY} ${x1 + isoDepthX},${yTop - isoDepthY} ${x1},${yTop}`}
                    fill={pal.top}
                  />
                  {/* Right Extruded Side Face */}
                  <polygon
                    points={`${x1},${yTop} ${x1 + isoDepthX},${yTop - isoDepthY} ${x1 + isoDepthX},${baselineY - isoDepthY} ${x1},${baselineY}`}
                    fill={pal.side}
                  />
                  {/* Floating Value Label */}
                  <text
                    x={p.x + isoDepthX * 0.35}
                    y={yTop - isoDepthY - 5}
                    textAnchor="middle"
                    className={`trend-3d-value ${isActive ? 'active' : ''}`}
                  >
                    {formatCompactInr(p.amount)}
                  </text>
                  {showLabel && (
                    <text
                      x={p.x}
                      y={VB_H - 10}
                      textAnchor="middle"
                      className={`trend-axis-label ${isActive ? 'active' : ''}`}
                    >
                      {p.shortDate}
                    </text>
                  )}
                  <rect
                    x={x0 - 6}
                    y={PAD_T - 12}
                    width={isoW + isoDepthX + 12}
                    height={plotH + PAD_B + 12}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(isActive ? null : idx)}
                    tabIndex={0}
                    aria-label={`${formatDmyDate(p.date)}: ${formatInr(p.amount)}`}
                  />
                </g>
              )
            })}

          {/* Subtle Bar Columns behind Daily Curve */}
          {mode === 'daily' &&
            points.map((p, idx) => {
              const h = Math.max(2, baselineY - p.y)
              return (
                <rect
                  key={`bar-${p.date}`}
                  x={p.x - barWidth / 2}
                  y={p.y}
                  width={barWidth}
                  height={h}
                  rx={Math.min(6, barWidth / 2)}
                  fill={`url(#bar-${gradId})`}
                  opacity={activeIndex === null || activeIndex === idx ? 1 : 0.4}
                />
              )
            })}

          {/* Smooth Area & Curve */}
          {!is3D && points.length > 1 && <path d={areaPath} fill={`url(#area-${gradId})`} />}
          {!is3D && points.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover Crosshair & Nodes (Line / Cumulative modes) */}
          {!is3D && hovered && (
            <line
              x1={hovered.x}
              y1={PAD_T}
              x2={hovered.x}
              y2={baselineY}
              className="trend-crosshair"
            />
          )}

          {!is3D &&
            points.map((p, idx) => {
              const isActive = activeIndex === idx
              const showLabel = idx % labelStep === 0 || idx === points.length - 1
              return (
                <g key={p.date}>
                  {showLabel && (
                    <text
                      x={p.x}
                      y={VB_H - 10}
                      textAnchor="middle"
                      className={`trend-axis-label ${isActive ? 'active' : ''}`}
                    >
                      {p.shortDate}
                    </text>
                  )}
                  {isActive && (
                    <circle cx={p.x} cy={p.y} r={11} fill={strokeColor} fillOpacity="0.18" />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={isActive ? 6 : 4.2}
                    fill="#ffffff"
                    stroke={strokeColor}
                    strokeWidth={isActive ? 3 : 2.3}
                  />
                  <rect
                    x={p.x - Math.max(16, plotW / Math.max(2, series.length * 2))}
                    y={PAD_T}
                    width={Math.max(32, plotW / Math.max(1, series.length))}
                    height={plotH + PAD_B}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(isActive ? null : idx)}
                    tabIndex={0}
                    aria-label={`${formatDmyDate(p.date)}: ${formatInr(p.amount)}`}
                  />
                </g>
              )
            })}
        </svg>
      </div>

      {/* Bottom Interactive Insights Panel (fills card height cleanly) */}
      <div className="trend-insights-grid">
        <div className="trend-insight-tile">
          <span className="trend-insight-label">Highest Day</span>
          <strong className="trend-insight-val tabular-nums">{formatInr(stats.peak.amount)}</strong>
          <span className="trend-insight-sub">
            {stats.peak.shortDate} · {stats.peak.count} {stats.peak.count === 1 ? 'bill' : 'bills'}
          </span>
        </div>

        <div className="trend-insight-tile">
          <span className="trend-insight-label">Lowest Day</span>
          <strong className="trend-insight-val tabular-nums">{formatInr(stats.lowest.amount)}</strong>
          <span className="trend-insight-sub">
            {stats.lowest.shortDate} · {stats.lowest.count} {stats.lowest.count === 1 ? 'bill' : 'bills'}
          </span>
        </div>

        <div className="trend-insight-tile">
          <span className="trend-insight-label">Budget Pace</span>
          <strong className={`trend-insight-val tabular-nums ${isOverBudget ? 'danger' : ''}`}>
            {budget > 0 ? `${budgetUsedPct}% used` : `${stats.totalBills} bills`}
          </strong>
          <div className="trend-pace-track">
            <div
              className={`trend-pace-fill ${isOverBudget ? 'over' : budgetUsedPct >= 80 ? 'warn' : ''}`}
              style={{ width: `${budget > 0 ? budgetUsedPct : 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Interactive Day Selector Pills */}
      <div className="trend-day-strip" aria-label="Select day to inspect">
        {points.map((p, idx) => {
          const isActive = activeIndex === idx
          return (
            <button
              key={`pill-${p.date}`}
              type="button"
              className={`trend-day-pill ${isActive ? 'active' : ''}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => setActiveIndex(isActive ? null : idx)}
            >
              <span
                className="trend-day-dot"
                style={{ backgroundColor: THREE_D_PALETTES[idx % THREE_D_PALETTES.length].frontTop }}
              />
              <span>{p.shortDate}</span>
              <strong className="tabular-nums">{formatCompactInr(p.amount)}</strong>
            </button>
          )
        })}
      </div>
    </div>
  )
}
