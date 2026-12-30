import { categoryLabel, formatCsvTime, formatDmyDate } from './billingHelpers'

const BRAND_PRIMARY = 'FFBE1E1E'
const BRAND_DARK = 'FF1F1916'
const SUBHEADER_BG = 'FFF3ECE4'
const ZEBRA_BG = 'FFFBF6F1'
const TOTAL_BG = 'FFFDEEEE'
const BORDER_COLOR = 'FFD6CBC0'

const GREEN_BG = 'FFDFF9EA'
const GREEN_TEXT = 'FF14532D'
const AMBER_BG = 'FFFEF1CF'
const AMBER_TEXT = 'FF7C3508'
const RED_BG = 'FFFEE2E2'
const RED_TEXT = 'FF991B1B'
const INFO_BG = 'FFE6FAF6'
const INFO_TEXT = 'FF0F766E'

const INR_FORMAT = '"₹"#,##0.00'
const PCT_FORMAT = '0.0%'

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: BORDER_COLOR } },
  left: { style: 'thin', color: { argb: BORDER_COLOR } },
  bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
  right: { style: 'thin', color: { argb: BORDER_COLOR } },
}

const TOTAL_BORDER = {
  top: { style: 'medium', color: { argb: BRAND_PRIMARY } },
  left: { style: 'thin', color: { argb: BORDER_COLOR } },
  bottom: { style: 'double', color: { argb: BRAND_PRIMARY } },
  right: { style: 'thin', color: { argb: BORDER_COLOR } },
}

function formatMonthTitle(month) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return month || 'All Months'
  const [year, m] = month.split('-').map(Number)
  return new Date(year, m - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  })
}

function applyBanner(sheet, title, subtitle, colCount) {
  sheet.mergeCells(1, 1, 1, colCount)
  const titleCell = sheet.getCell(1, 1)
  titleCell.value = title
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_PRIMARY } }
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(1).height = 30

  sheet.mergeCells(2, 1, 2, colCount)
  const subCell = sheet.getCell(2, 1)
  subCell.value = subtitle
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: BRAND_DARK } }
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUBHEADER_BG } }
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  sheet.getRow(2).height = 20
}

function applySectionTitle(sheet, rowIndex, text, colCount) {
  sheet.mergeCells(rowIndex, 1, rowIndex, colCount)
  const cell = sheet.getCell(rowIndex, 1)
  cell.value = text
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: BRAND_PRIMARY } }
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUBHEADER_BG } }
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  for (let c = 1; c <= colCount; c++) {
    sheet.getCell(rowIndex, c).border = {
      bottom: { style: 'medium', color: { argb: BRAND_PRIMARY } },
    }
  }
  sheet.getRow(rowIndex).height = 22
}

function applyTableHeader(sheet, rowIndex, headers, alignments = []) {
  const row = sheet.getRow(rowIndex)
  headers.forEach((h, idx) => {
    const cell = row.getCell(idx + 1)
    cell.value = h
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_DARK } }
    cell.alignment = {
      vertical: 'middle',
      horizontal: alignments[idx] || 'left',
      wrapText: true,
    }
    cell.border = THIN_BORDER
  })
  row.height = 23
}

function styleStatusCell(cell, text) {
  const upper = String(text || '').toUpperCase()
  let bg = SUBHEADER_BG
  let fg = BRAND_DARK
  if (
    upper.includes('VERIFIED') ||
    upper.includes('SETTLED') ||
    upper.includes('PAID BACK') ||
    upper.includes('REIMBURSED') ||
    upper.includes('AVAILABLE')
  ) {
    bg = GREEN_BG
    fg = GREEN_TEXT
  } else if (upper.includes('REJECT') || upper.includes('OVER') || upper.includes('DUE')) {
    bg = RED_BG
    fg = RED_TEXT
  } else if (upper.includes('PENDING') || upper.includes('OWN')) {
    bg = AMBER_BG
    fg = AMBER_TEXT
  } else if (upper.includes('ALLOCATED')) {
    bg = INFO_BG
    fg = INFO_TEXT
  }
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: fg } }
  cell.alignment = { vertical: 'middle', horizontal: 'center' }
}

function applyWidths(sheet, widths) {
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w
  })
}

export async function exportExpenseExcel({ month, summary, analytics, bills }) {
  const ExcelJSModule = await import('exceljs')
  const ExcelJS = ExcelJSModule.default || ExcelJSModule
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Anbin Illam'
  workbook.created = new Date()

  const monthLabel = formatMonthTitle(month)
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
  const subtitle = `Period: ${monthLabel}  |  Generated: ${generatedAt}  |  Anbin Illam Hostel Community Platform`

  const allocatedBudget = Number(summary?.allocatedAmount || 0)
  const allocatedSpent = Number(summary?.allocatedSpent || 0)
  const memberOwnSpent = Number(summary?.memberOwnSpent || 0)
  const memberOwnPending = Number(summary?.memberOwnPending || 0)
  const totalSpent = Number(summary?.totalSpent || 0)
  const remaining = Number(summary?.remainingAmount || 0)
  const weekly = summary?.weeklyBreakdown || []
  const contributions = summary?.memberContributions || []
  const entries = summary?.entries || []
  const categories = analytics?.categories || []
  const allBills = Array.isArray(bills) ? bills : []

  // ========================================================================
  // SHEET 1: SUMMARY
  // ========================================================================
  const sSummary = workbook.addWorksheet('Summary', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 2 }],
  })
  applyBanner(sSummary, `ANBIN ILLAM — Monthly Food Expense Report`, subtitle, 6)
  applyWidths(sSummary, [26, 22, 18, 18, 18, 14])

  // Budget Overview
  let r = 4
  applySectionTitle(sSummary, r++, '1. MONTHLY BUDGET OVERVIEW', 6)
  applyTableHeader(sSummary, r++, ['Metric', 'Amount / Status', 'Notes', '', '', ''], ['left', 'right', 'left'])
  sSummary.mergeCells(r - 1, 3, r - 1, 6)

  const budgetRows = [
    ['Monthly Allocated Budget', allocatedBudget, summary?.budgetNotes || monthLabel, INR_FORMAT, null],
    ['Allocated Fund Spent', allocatedSpent, 'Paid from hostel food budget', INR_FORMAT, null],
    ['Member Own Money Spent', memberOwnSpent, 'Paid out of pocket by members', INR_FORMAT, null],
    ['Total Food Expense', { formula: `B${r + 1}+B${r + 2}`, result: totalSpent }, 'Allocated + Member Own Money', INR_FORMAT, true],
    ['Pending Payback to Members', memberOwnPending, 'Unreimbursed own-money amount', INR_FORMAT, null],
    [
      remaining < 0 ? 'Over Budget (Shortfall)' : 'Remaining Budget',
      { formula: `B${r}-B${r + 3}`, result: remaining },
      remaining < 0 ? 'Allocated amount exceeded' : 'Available from allocated budget',
      INR_FORMAT,
      remaining < 0 ? 'OVER' : 'AVAILABLE',
    ],
  ]

  budgetRows.forEach(([label, val, note, numFmt, badge], idx) => {
    const row = sSummary.getRow(r)
    const c1 = row.getCell(1)
    const c2 = row.getCell(2)
    const c3 = row.getCell(3)
    sSummary.mergeCells(r, 3, r, 6)
    c1.value = label
    c2.value = val
    c3.value = note
    c2.numFmt = numFmt
    const bg = badge === true ? TOTAL_BG : idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
    ;[c1, c2, c3, row.getCell(4), row.getCell(5), row.getCell(6)].forEach((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
      cell.border = badge === true ? TOTAL_BORDER : THIN_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: badge === true }
    })
    c1.alignment = { vertical: 'middle', horizontal: 'left' }
    c2.alignment = { vertical: 'middle', horizontal: 'right' }
    c3.alignment = { vertical: 'middle', horizontal: 'left' }
    if (badge === 'OVER') styleStatusCell(c2, 'OVER')
    if (badge === 'AVAILABLE') styleStatusCell(c2, 'AVAILABLE')
    if (typeof badge === 'string') c2.alignment = { vertical: 'middle', horizontal: 'right' }
    row.height = 21
    r++
  })

  // Weekly Expense Breakdown
  r++
  applySectionTitle(sSummary, r++, '2. WEEKLY EXPENSE BREAKDOWN', 6)
  applyTableHeader(
    sSummary,
    r++,
    ['Week', 'Date Range', 'Allocated Spent', 'Member Own Spent', 'Total Spent', 'Entries'],
    ['left', 'center', 'right', 'right', 'right', 'center']
  )
  const weekStartRow = r
  weekly.forEach((w, idx) => {
    const row = sSummary.getRow(r)
    const allocVal = Number(w.allocatedAmount || 0)
    const ownVal = Number(w.memberOwnAmount || 0)
    const totVal = Number(w.totalAmount || 0)
    row.values = [
      `Week ${w.weekNumber}`,
      `${formatDmyDate(w.startDate)} – ${formatDmyDate(w.endDate)}`,
      allocVal,
      ownVal,
      { formula: `C${r}+D${r}`, result: totVal },
      Number(w.entryCount || 0),
    ]
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
      cell.border = THIN_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: c === 5 }
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'left' : c === 2 || c === 6 ? 'center' : 'right',
      }
    }
    row.getCell(3).numFmt = INR_FORMAT
    row.getCell(4).numFmt = INR_FORMAT
    row.getCell(5).numFmt = INR_FORMAT
    row.height = 20
    r++
  })
  if (weekly.length > 0) {
    const weekEndRow = r - 1
    const totRow = sSummary.getRow(r)
    totRow.values = [
      'Monthly Total',
      '',
      { formula: `SUM(C${weekStartRow}:C${weekEndRow})`, result: allocatedSpent },
      { formula: `SUM(D${weekStartRow}:D${weekEndRow})`, result: memberOwnSpent },
      { formula: `SUM(E${weekStartRow}:E${weekEndRow})`, result: totalSpent },
      { formula: `SUM(F${weekStartRow}:F${weekEndRow})`, result: entries.length },
    ]
    for (let c = 1; c <= 6; c++) {
      const cell = totRow.getCell(c)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } }
      cell.border = TOTAL_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: true }
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'left' : c === 6 ? 'center' : 'right',
      }
    }
    totRow.getCell(3).numFmt = INR_FORMAT
    totRow.getCell(4).numFmt = INR_FORMAT
    totRow.getCell(5).numFmt = INR_FORMAT
    totRow.height = 22
    r++
  }

  // Category Breakdown
  r++
  applySectionTitle(sSummary, r++, '3. VERIFIED BILLS — CATEGORY BREAKDOWN', 6)
  applyTableHeader(
    sSummary,
    r++,
    ['Category', 'Bills Count', 'Total Amount', '% Share'],
    ['left', 'center', 'right', 'right']
  )
  const catRows = categories.filter((c) => Number(c.totalAmount || 0) > 0)
  const catStartRow = r
  const catTotalSum = catRows.reduce((sum, c) => sum + Number(c.totalAmount || 0), 0)
  if (catRows.length === 0) {
    sSummary.mergeCells(r, 1, r, 6)
    const empty = sSummary.getCell(r, 1)
    empty.value = 'No verified bills for this month yet.'
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF665B53' } }
    empty.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
    empty.border = THIN_BORDER
    sSummary.getRow(r).height = 20
  } else {
    catRows.forEach((cat, idx) => {
      const row = sSummary.getRow(r)
      const amt = Number(cat.totalAmount || 0)
      row.values = [
        cat.label || categoryLabel(cat.category),
        Number(cat.count || 0),
        amt,
        catTotalSum > 0 ? amt / catTotalSum : 0,
      ]
      const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
      for (let c = 1; c <= 4; c++) {
        const cell = row.getCell(c)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
        cell.border = THIN_BORDER
        cell.font = { name: 'Calibri', size: 10 }
        cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : c === 2 ? 'center' : 'right' }
      }
      row.getCell(3).numFmt = INR_FORMAT
      row.getCell(4).numFmt = PCT_FORMAT
      row.height = 20
      r++
    })
    const catEndRow = r - 1
    const totRow = sSummary.getRow(r)
    totRow.values = [
      'Total Verified Bills',
      { formula: `SUM(B${catStartRow}:B${catEndRow})`, result: catRows.reduce((s, c) => s + Number(c.count || 0), 0) },
      { formula: `SUM(C${catStartRow}:C${catEndRow})`, result: catTotalSum },
      { formula: `SUM(D${catStartRow}:D${catEndRow})`, result: 1 },
    ]
    for (let c = 1; c <= 4; c++) {
      const cell = totRow.getCell(c)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } }
      cell.border = TOTAL_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: true }
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : c === 2 ? 'center' : 'right' }
    }
    totRow.getCell(3).numFmt = INR_FORMAT
    totRow.getCell(4).numFmt = PCT_FORMAT
    totRow.height = 22
  }

  // ========================================================================
  // SHEET 2: MEMBER PAYBACK
  // ========================================================================
  const sPayback = workbook.addWorksheet('Member Payback', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 4 }],
  })
  applyBanner(sPayback, 'ANBIN ILLAM — Member Own Money & Payback Tracker', subtitle, 7)
  applyWidths(sPayback, [16, 26, 10, 18, 18, 18, 14])
  applyTableHeader(
    sPayback,
    4,
    ['Member Code', 'Member Name', 'Entries', 'Total Given', 'Pending Payback', 'Already Paid Back', 'Status'],
    ['center', 'left', 'center', 'right', 'right', 'right', 'center']
  )
  let pr = 5
  if (contributions.length === 0) {
    sPayback.mergeCells(pr, 1, pr, 7)
    const empty = sPayback.getCell(pr, 1)
    empty.value = 'No member own-money contributions recorded for this month.'
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF665B53' } }
    empty.alignment = { vertical: 'middle', horizontal: 'center' }
    empty.border = THIN_BORDER
    sPayback.getRow(pr).height = 22
  } else {
    contributions.forEach((c, idx) => {
      const row = sPayback.getRow(pr)
      const pending = Number(c.pendingAmount || 0)
      const statusText = pending > 0 ? 'Pending' : 'Settled'
      row.values = [
        c.memberCode || '—',
        c.memberName || 'Member',
        Number(c.entryCount || 0),
        Number(c.totalAmount || 0),
        pending,
        Number(c.reimbursedAmount || 0),
        statusText,
      ]
      const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
      for (let col = 1; col <= 7; col++) {
        const cell = row.getCell(col)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
        cell.border = THIN_BORDER
        cell.font = { name: 'Calibri', size: 10, bold: col === 4 }
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 2 ? 'left' : col === 4 || col === 5 || col === 6 ? 'right' : 'center',
        }
      }
      row.getCell(4).numFmt = INR_FORMAT
      row.getCell(5).numFmt = INR_FORMAT
      row.getCell(6).numFmt = INR_FORMAT
      styleStatusCell(row.getCell(7), statusText)
      row.height = 21
      pr++
    })
    const totRow = sPayback.getRow(pr)
    totRow.values = [
      '',
      'Total Own Money',
      { formula: `SUM(C5:C${pr - 1})`, result: contributions.reduce((s, c) => s + Number(c.entryCount || 0), 0) },
      { formula: `SUM(D5:D${pr - 1})`, result: memberOwnSpent },
      { formula: `SUM(E5:E${pr - 1})`, result: memberOwnPending },
      { formula: `SUM(F5:F${pr - 1})`, result: memberOwnSpent - memberOwnPending },
      memberOwnPending > 0 ? 'Pending' : 'Settled',
    ]
    for (let col = 1; col <= 7; col++) {
      const cell = totRow.getCell(col)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } }
      cell.border = TOTAL_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: true }
      cell.alignment = {
        vertical: 'middle',
        horizontal: col === 2 ? 'left' : col === 4 || col === 5 || col === 6 ? 'right' : 'center',
      }
    }
    totRow.getCell(4).numFmt = INR_FORMAT
    totRow.getCell(5).numFmt = INR_FORMAT
    totRow.getCell(6).numFmt = INR_FORMAT
    totRow.height = 22
  }

  // ========================================================================
  // SHEET 3: EXPENSE ENTRIES
  // ========================================================================
  const sEntries = workbook.addWorksheet('Expense Entries', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 4 }],
  })
  applyBanner(sEntries, 'ANBIN ILLAM — Detailed Food Expense Entries', subtitle, 7)
  applyWidths(sEntries, [14, 34, 15, 24, 16, 15, 32])
  applyTableHeader(
    sEntries,
    4,
    ['Date', 'Description', 'Source', 'Paid By', 'Amount', 'Status', 'Notes'],
    ['center', 'left', 'center', 'left', 'right', 'center', 'left']
  )
  let er = 5
  if (entries.length === 0) {
    sEntries.mergeCells(er, 1, er, 7)
    const empty = sEntries.getCell(er, 1)
    empty.value = 'No expense entries recorded for this month.'
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF665B53' } }
    empty.alignment = { vertical: 'middle', horizontal: 'center' }
    empty.border = THIN_BORDER
    sEntries.getRow(er).height = 22
  } else {
    entries.forEach((e, idx) => {
      const row = sEntries.getRow(er)
      const isOwn = e.paymentSource === 'MEMBER_OWN'
      const srcLabel = isOwn ? 'Own Money' : 'Allocated'
      const statusLabel = isOwn ? (e.reimbursed ? 'Paid Back' : 'Pending') : '—'
      row.values = [
        formatDmyDate(e.expenseDate),
        e.title || '',
        srcLabel,
        isOwn ? `${e.paidByMemberName || 'Member'}${e.paidByMemberCode ? ` (${e.paidByMemberCode})` : ''}` : 'Hostel Food Fund',
        Number(e.amount || 0),
        statusLabel,
        e.notes || '',
      ]
      const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
      for (let col = 1; col <= 7; col++) {
        const cell = row.getCell(col)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
        cell.border = THIN_BORDER
        cell.font = { name: 'Calibri', size: 10, bold: col === 5 }
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 5 ? 'right' : col === 1 || col === 3 || col === 6 ? 'center' : 'left',
          wrapText: col === 2 || col === 7,
        }
      }
      row.getCell(5).numFmt = INR_FORMAT
      styleStatusCell(row.getCell(3), srcLabel)
      if (isOwn) styleStatusCell(row.getCell(6), statusLabel)
      row.height = 21
      er++
    })
    const totRow = sEntries.getRow(er)
    totRow.values = [
      '',
      'Total Expense Entries',
      '',
      '',
      { formula: `SUM(E5:E${er - 1})`, result: totalSpent },
      '',
      '',
    ]
    for (let col = 1; col <= 7; col++) {
      const cell = totRow.getCell(col)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } }
      cell.border = TOTAL_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: true }
      cell.alignment = { vertical: 'middle', horizontal: col === 5 ? 'right' : 'left' }
    }
    totRow.getCell(5).numFmt = INR_FORMAT
    totRow.height = 22
  }

  // ========================================================================
  // SHEET 4: BILLS LEDGER (Full Details + Verified / Unverified + Final Tally)
  // ========================================================================
  const sBills = workbook.addWorksheet('Bills Ledger', {
    views: [{ showGridLines: true, state: 'frozen', ySplit: 2 }],
  })
  applyBanner(sBills, 'ANBIN ILLAM — Uploaded Bills Ledger & Final Tally', subtitle, 11)
  applyWidths(sBills, [13, 21, 24, 18, 13, 24, 28, 15, 16, 15, 24])

  const verifiedBills = allBills.filter((b) => b.status === 'VERIFIED')
  const unverifiedBills = allBills.filter((b) => b.status !== 'VERIFIED')
  const verifiedTotal = verifiedBills.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
  const verifiedAllocatedTotal = verifiedBills
    .filter((b) => b.paymentSource !== 'MEMBER_OWN')
    .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
  const verifiedOwnTotal = verifiedBills
    .filter((b) => b.paymentSource === 'MEMBER_OWN')
    .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
  const verifiedOwnPending = verifiedBills
    .filter((b) => b.paymentSource === 'MEMBER_OWN' && !b.reimbursed)
    .reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)
  const unverifiedTotal = unverifiedBills.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0)

  const formatUploadTimestamp = (createdAt) => {
    if (!createdAt) return '—'
    const dt = new Date(createdAt)
    if (Number.isNaN(dt.getTime())) return '—'
    return `${dt.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })}, ${formatCsvTime(createdAt)}`
  }

  const billHeaders = [
    'Date',
    'Timestamp',
    'Shop Name',
    'Category',
    'Paid With',
    'Who Paid',
    'Items / Details',
    'Amount',
    'Status',
    'Payback',
    'Admin Notes',
  ]
  const billAligns = ['center', 'center', 'left', 'left', 'center', 'left', 'left', 'right', 'center', 'center', 'left']

  const writeBillSection = (startRow, heading, rows, subtotalLabel, subtotalValue) => {
    let br = startRow
    applySectionTitle(sBills, br++, heading, 11)
    applyTableHeader(sBills, br++, billHeaders, billAligns)
    const dataStart = br
    if (rows.length === 0) {
      sBills.mergeCells(br, 1, br, 11)
      const empty = sBills.getCell(br, 1)
      empty.value = 'No bills in this section.'
      empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF665B53' } }
      empty.alignment = { vertical: 'middle', horizontal: 'center' }
      empty.border = THIN_BORDER
      sBills.getRow(br).height = 20
      return { nextRow: br + 1, dataStart: null, dataEnd: null, totalRow: null }
    }
    rows.forEach((b, idx) => {
      const row = sBills.getRow(br)
      const isOwn = b.paymentSource === 'MEMBER_OWN'
      const paidWith = isOwn ? 'Own Money' : 'Allocated'
      const uploader = b.uploadedByName || b.uploadedByUsername || 'Member'
      const whoPaid = isOwn ? uploader : `Hostel Fund (by ${uploader})`
      const paybackLabel =
        isOwn && b.status === 'VERIFIED' ? (b.reimbursed ? 'Paid Back' : 'Payback Due') : isOwn ? 'Pending Verify' : '—'

      row.values = [
        formatDmyDate(b.billDate),
        formatUploadTimestamp(b.createdAt),
        b.vendorName || '',
        b.category === 'OTHER' && b.customCategory ? b.customCategory : categoryLabel(b.category),
        paidWith,
        whoPaid,
        b.itemsSummary || '',
        Number(b.totalAmount || 0),
        b.status || 'PENDING_REVIEW',
        paybackLabel,
        b.adminNotes || '',
      ]
      const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
      for (let col = 1; col <= 11; col++) {
        const cell = row.getCell(col)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
        cell.border = THIN_BORDER
        cell.font = { name: 'Calibri', size: 10, bold: col === 8 }
        cell.alignment = {
          vertical: 'middle',
          horizontal: billAligns[col - 1],
          wrapText: col === 3 || col === 6 || col === 7 || col === 11,
        }
      }
      row.getCell(8).numFmt = INR_FORMAT
      styleStatusCell(row.getCell(5), paidWith)
      styleStatusCell(row.getCell(9), b.status)
      if (isOwn) styleStatusCell(row.getCell(10), paybackLabel)
      row.height = 22
      br++
    })
    const dataEnd = br - 1
    const totRow = sBills.getRow(br)
    totRow.values = [
      '', '', '', '', '', '', subtotalLabel,
      { formula: `SUM(H${dataStart}:H${dataEnd})`, result: subtotalValue },
      '', '', '',
    ]
    for (let col = 1; col <= 11; col++) {
      const cell = totRow.getCell(col)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } }
      cell.border = TOTAL_BORDER
      cell.font = { name: 'Calibri', size: 10, bold: true }
      cell.alignment = { vertical: 'middle', horizontal: col === 8 ? 'right' : 'left' }
    }
    totRow.getCell(8).numFmt = INR_FORMAT
    totRow.height = 22
    return { nextRow: br + 1, dataStart, dataEnd, totalRow: br }
  }

  const secA = writeBillSection(4, `VERIFIED BILLS (${verifiedBills.length})`, verifiedBills, 'Verified Bills Subtotal', verifiedTotal)
  const secB = writeBillSection(secA.nextRow + 1, `UNVERIFIED BILLS — PENDING / REJECTED (${unverifiedBills.length})`, unverifiedBills, 'Unverified Bills Subtotal', unverifiedTotal)

  // FINAL TALLY SECTION
  let tr = secB.nextRow + 1
  applySectionTitle(sBills, tr++, 'FINAL TALLY — ALLOCATED BUDGET VS TOTAL SPENDING', 11)
  applyTableHeader(sBills, tr++, ['Tally Item', '', '', '', '', '', '', 'Amount', 'Status / Note', '', ''], ['left', 'left', 'left', 'left', 'left', 'left', 'left', 'right', 'left', 'left', 'left'])
  sBills.mergeCells(tr - 1, 1, tr - 1, 7)
  sBills.mergeCells(tr - 1, 9, tr - 1, 11)

  const allocatedSpendFormula =
    secA.dataStart && secA.dataEnd
      ? { formula: `SUMIF(E${secA.dataStart}:E${secA.dataEnd},"Allocated",H${secA.dataStart}:H${secA.dataEnd})`, result: verifiedAllocatedTotal }
      : verifiedAllocatedTotal
  const ownSpendFormula =
    secA.dataStart && secA.dataEnd
      ? { formula: `SUMIF(E${secA.dataStart}:E${secA.dataEnd},"Own Money",H${secA.dataStart}:H${secA.dataEnd})`, result: verifiedOwnTotal }
      : verifiedOwnTotal

  const budgetRowIdx = tr
  const allocSpendRowIdx = tr + 1
  const ownSpendRowIdx = tr + 2
  const totalSpendRowIdx = tr + 3
  const diffValue = allocatedBudget - verifiedTotal

  const tallyRows = [
    ['Allocated Amount (Monthly Food Budget)', allocatedBudget, 'Budget set by Admin', false, null],
    ['Spent from Allocated Money (Verified)', allocatedSpendFormula, 'Hostel food fund used', false, null],
    ['Spent from Member Own Money (Verified)', ownSpendFormula, 'Paid out of pocket by members', false, null],
    ['Total Spending Money (Verified)', { formula: `H${allocSpendRowIdx}+H${ownSpendRowIdx}`, result: verifiedTotal }, 'Allocated + Member Own Money', true, null],
    ['Pending Payback to Members', verifiedOwnPending, verifiedOwnPending > 0 ? 'Pending Reimbursement' : 'Settled', false, verifiedOwnPending > 0 ? 'PENDING' : 'SETTLED'],
    [
      diffValue < 0 ? 'Over Budget By (Shortfall)' : 'Remaining Allocated Budget',
      { formula: `H${budgetRowIdx}-H${totalSpendRowIdx}`, result: diffValue },
      diffValue < 0 ? 'OVER BUDGET' : 'AVAILABLE',
      true,
      diffValue < 0 ? 'OVER' : 'AVAILABLE',
    ],
    ['Unverified / Pending Bills (Not Included in Total)', unverifiedTotal, 'Awaiting Admin verification', false, null],
  ]

  tallyRows.forEach(([label, val, note, isBold, statusTone], idx) => {
    const row = sBills.getRow(tr)
    sBills.mergeCells(tr, 1, tr, 7)
    sBills.mergeCells(tr, 9, tr, 11)
    row.getCell(1).value = label
    row.getCell(8).value = val
    row.getCell(9).value = note
    row.getCell(8).numFmt = INR_FORMAT
    const bg = isBold ? TOTAL_BG : idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF'
    for (let col = 1; col <= 11; col++) {
      const cell = row.getCell(col)
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } }
      cell.border = isBold ? TOTAL_BORDER : THIN_BORDER
      cell.font = { name: 'Calibri', size: isBold ? 11 : 10, bold: isBold || col === 8 }
      cell.alignment = { vertical: 'middle', horizontal: col === 8 ? 'right' : 'left', indent: col === 1 ? 1 : 0 }
    }
    if (statusTone) {
      styleStatusCell(row.getCell(9), statusTone)
      row.getCell(9).alignment = { vertical: 'middle', horizontal: 'center' }
    }
    row.height = isBold ? 24 : 21
    tr++
  })

  // Generate & download .xlsx
  const buffer = await workbook.xlsx.writeBuffer()
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `anbin-illam-expense-${month || 'all'}.xlsx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
