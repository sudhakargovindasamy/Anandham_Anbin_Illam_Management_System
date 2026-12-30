import { Badge } from '../components/Badge'
import { BILL_CATEGORIES } from './ocr'

export const DEFAULT_SHOP_OPTIONS = [
  'Shop 1 (Update name)',
  'Shop 2 (Update name)',
  'Shop 3 (Update name)',
  'Shop 4 (Update name)',
  'Shop 5 (Update name)',
  'Shop 6 (Update name)',
]

export const CATEGORY_COLORS = {
  VEGETABLES: '#16a34a',
  FLOUR_GRAINS: '#d97706',
  MASALA_SPICES: '#dc2626',
  GROCERIES: '#be1e1e',
  DAIRY_BEVERAGES: '#0f766e',
  GAS_UTILITIES: '#2563eb',
  OTHER: '#7c3aed',
}

export function formatInr(value) {
  const num = Number(value || 0)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)
}

export function categoryLabel(value) {
  return BILL_CATEGORIES.find((c) => c.value === value)?.label || value || 'Other'
}

export function billStatusBadge(status) {
  switch (status) {
    case 'VERIFIED':
      return <Badge tone="success">Verified</Badge>
    case 'REJECTED':
      return <Badge tone="danger">Rejected</Badge>
    default:
      return <Badge tone="warning">Pending Review</Badge>
  }
}

export function billPaymentBadge(bill) {
  if (bill?.paymentSource === 'MEMBER_OWN') {
    return (
      <span className="row-wrap" style={{ gap: '0.3rem' }}>
        <Badge tone="warning">Own Money</Badge>
        {bill.status === 'VERIFIED' &&
          (bill.reimbursed ? (
            <Badge tone="success">Paid Back</Badge>
          ) : (
            <Badge tone="danger">Payback Due</Badge>
          ))}
      </span>
    )
  }
  return <Badge tone="info">Allocated</Badge>
}

export function isoToDmy(isoValue) {
  const match = String(isoValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ''
  return `${match[3]}/${match[2]}/${match[1]}`
}

export function dmyToIso(dmyValue) {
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

export function formatDmyDate(value) {
  if (!value) return '—'
  return isoToDmy(value) || String(value)
}

export function formatCsvTime(createdAt) {
  if (!createdAt) return '—'
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}
