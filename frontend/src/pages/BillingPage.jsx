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
import {
  DEFAULT_SHOP_OPTIONS,
  billPaymentBadge,
  billStatusBadge,
  categoryLabel,
  dmyToIso,
  formatDmyDate,
  formatInr,
  isoToDmy,
} from '../utils/billingHelpers'
import { formatTimestamp, todayIsoDate } from '../utils/date'
import { LiveCameraModal } from '../components/LiveCameraModal'
import { BILL_CATEGORIES, prepareReceiptImage } from '../utils/ocr'

export function BillingPage() {
  const { canManageFinance: isAdmin } = useAuth()
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const previewObjectUrlRef = useRef('')

  const today = todayIsoDate()
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [myBills, setMyBills] = useState([])
  const [adminBills, setAdminBills] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [shops, setShops] = useState([])
  const [customCategories, setCustomCategories] = useState([])
  const [shopsModalOpen, setShopsModalOpen] = useState(false)
  const [newShopName, setNewShopName] = useState('')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [shopBusy, setShopBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  // Upload form state
  const [billDate, setBillDate] = useState(() => isoToDmy(today))
  const [shopChoice, setShopChoice] = useState(DEFAULT_SHOP_OPTIONS[0])
  const [vendorName, setVendorName] = useState(DEFAULT_SHOP_OPTIONS[0])
  const [categoryChoice, setCategoryChoice] = useState('GROCERIES')
  const [category, setCategory] = useState('GROCERIES')
  const [customCategory, setCustomCategory] = useState('')
  const [totalAmount, setTotalAmount] = useState('')
  const [paymentSource, setPaymentSource] = useState('ALLOCATED')
  const [itemsSummary, setItemsSummary] = useState('')
  const [receiptImage, setReceiptImage] = useState('')
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptSizeKb, setReceiptSizeKb] = useState(0)
  const [compressingImage, setCompressingImage] = useState(false)
  const [cameraModalOpen, setCameraModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Local OCR state
  const [ocrHealth, setOcrHealth] = useState(null)
  const [ocrMode, setOcrMode] = useState('auto')
  const [ocrScanning, setOcrScanning] = useState(false)
  const [ocrResult, setOcrResult] = useState(null)
  const [ocrItems, setOcrItems] = useState([])
  const [ocrRawText, setOcrRawText] = useState('')
  const [ocrBillNo, setOcrBillNo] = useState('')
  const [ocrUncertain, setOcrUncertain] = useState({})
  const [ocrConfirmed, setOcrConfirmed] = useState(false)
  const [showRawOcr, setShowRawOcr] = useState(false)
  const [notBillPopup, setNotBillPopup] = useState(null)
  const [duplicateBillPopup, setDuplicateBillPopup] = useState('')

  // Inspect / Review modal state
  const [inspectBill, setInspectBill] = useState(null)
  const [adminNotes, setAdminNotes] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [suggestShopName, setSuggestShopName] = useState('')
  const [suggestCategoryName, setSuggestCategoryName] = useState('')

  const normalizeKey = (val) => (val || '').toLowerCase().replace(/[^a-z0-9]/g, '')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [myData, listData, analyticsData, shopsData, categoriesData] = await Promise.all([
        billsApi.my().catch(() => []),
        isAdmin
          ? billsApi.list({
              month: selectedMonth || undefined,
              category: categoryFilter || undefined,
              status: statusFilter || undefined,
            })
          : Promise.resolve([]),
        isAdmin ? billsApi.analytics(selectedMonth || undefined).catch(() => null) : Promise.resolve(null),
        billsApi.shops().catch(() => []),
        billsApi.categories().catch(() => []),
      ])
      setMyBills(myData || [])
      setShops(Array.isArray(shopsData) ? shopsData : [])
      setCustomCategories(Array.isArray(categoriesData) ? categoriesData : [])
      if (isAdmin) {
        setAdminBills(listData || [])
        setAnalytics(analyticsData)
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
    let active = true
    billsApi
      .ocrHealth()
      .then((health) => {
        if (active) setOcrHealth(health)
      })
      .catch(() => {
        if (active) setOcrHealth({ status: 'DOWN' })
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(''), 3500)
    return () => clearTimeout(timer)
  }, [feedback])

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
        label: 'Monthly Verified Bills',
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

  const shopOptions = useMemo(() => {
    if (shops.length > 0) {
      return shops.map((s) => s.name)
    }
    return DEFAULT_SHOP_OPTIONS
  }, [shops])

  const formatItemsSummaryFromRows = (rows) =>
    rows
      .filter((it) => (it.name || '').trim())
      .map((it) => {
        const details = []
        if (it.qty !== '' && it.qty !== null && it.qty !== undefined) details.push(`${it.qty}`)
        if (it.amount !== '' && it.amount !== null && it.amount !== undefined) {
          const num = Number.parseFloat(it.amount)
          if (Number.isFinite(num)) details.push(`Rs.${num.toFixed(2)}`)
        }
        const cleanName = it.name.trim()
        return details.length > 0 ? `${cleanName} (${details.join(', ')})` : cleanName
      })
      .join(', ')
      .slice(0, 1000)

  const applyReceiptFile = (file, sourceLabel = 'selected') => {
    if (!file) return
    setError('')
    setFeedback('')
    setOcrResult(null)
    setOcrItems([])
    setOcrRawText('')
    setOcrBillNo('')
    setOcrUncertain({})
    setOcrConfirmed(false)

    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
      previewObjectUrlRef.current = ''
    }
    const previewUrl = URL.createObjectURL(file)
    previewObjectUrlRef.current = previewUrl
    const sizeKb = Math.max(1, Math.round(file.size / 1024))
    setReceiptFile(file)
    setReceiptImage(previewUrl)
    setReceiptSizeKb(sizeKb)
    setFeedback(
      `Original receipt photo ${sourceLabel} (${sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`}). Full quality kept for OCR — compressed only when saving.`
    )
  }

  const handleReceiptSelected = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    applyReceiptFile(file, 'uploaded')
  }

  useEffect(() => {
    return () => {
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current)
        previewObjectUrlRef.current = ''
      }
    }
  }, [])

  const handleScanReceipt = async () => {
    if (!receiptFile) {
      setError('Upload a receipt photo first before running OCR.')
      return
    }
    setError('')
    setFeedback('')
    setOcrScanning(true)
    setOcrConfirmed(false)

    try {
      const data = await billsApi.ocrScan(receiptFile, ocrMode)

      if (data?.isBill === false) {
        setOcrResult(null)
        setOcrItems([])
        setOcrUncertain({})
        setOcrRawText(data?.rawText || '')
        setOcrConfirmed(false)
        setNotBillPopup({
          reason:
            data?.notBillReason ||
            'The uploaded photo does not appear to be a valid bill or receipt.',
          rawText: data?.rawText || '',
        })
        setOcrHealth((prev) => ({ ...prev, status: 'UP' }))
        return
      }

      setOcrResult(data)
      setOcrRawText(data?.rawText || '')
      setOcrBillNo(data?.billNo?.value || '')

      const uncertainMap = {}
      if (data?.vendorName?.uncertain || !data?.vendorName?.value) {
        uncertainMap.vendorName = data?.vendorName?.reason || 'Please verify shop name'
      }
      if (data?.billDate?.uncertain || !data?.billDate?.value) {
        uncertainMap.billDate = data?.billDate?.reason || 'Please verify bill date'
      }
      if (data?.totalAmount?.uncertain || !data?.totalAmount?.value) {
        uncertainMap.totalAmount = data?.totalAmount?.reason || 'Please verify total amount'
      }
      if (data?.category?.uncertain || !data?.category?.value) {
        uncertainMap.category = data?.category?.reason || 'Please verify category'
      }
      setOcrUncertain(uncertainMap)

      if (data?.vendorName?.value) {
        const scannedVendor = data.vendorName.value.trim()
        const scannedKey = normalizeKey(scannedVendor)
        const matchedShop = shopOptions.find((s) => {
          const optKey = normalizeKey(s)
          return optKey === scannedKey || (optKey.length >= 6 && scannedKey.length >= 6 && (optKey.includes(scannedKey) || scannedKey.includes(optKey)))
        })
        if (matchedShop) {
          setShopChoice(matchedShop)
          setVendorName(matchedShop)
        } else {
          setShopChoice('OTHER')
          setVendorName(scannedVendor)
        }
      }

      if (data?.billDate?.value) {
        setBillDate(isoToDmy(data.billDate.value))
      }

      if (data?.totalAmount?.value) {
        setTotalAmount(String(data.totalAmount.value))
      }

      const ocrBlob = `${data?.vendorName?.value || ''}\n${data?.itemsSummary || ''}\n${data?.rawText || ''}`.toLowerCase()
      const matchedCustomCat = customCategories.find((c) => {
        const name = (c.name || '').trim().toLowerCase()
        return name.length >= 3 && ocrBlob.includes(name)
      })
      if (matchedCustomCat) {
        setCategoryChoice(`CUSTOM:${matchedCustomCat.name}`)
        setCategory('OTHER')
        setCustomCategory(matchedCustomCat.name)
      } else if (
        data?.category?.value &&
        BILL_CATEGORIES.some((c) => c.value === data.category.value)
      ) {
        setCategoryChoice(data.category.value)
        setCategory(data.category.value)
        setCustomCategory('')
      }

      const extractedItems = Array.isArray(data?.items)
        ? data.items.map((it) => ({
            name: it.name || '',
            mrp: it.mrp ?? '',
            qty: it.qty ?? '',
            rate: it.rate ?? '',
            amount: it.amount ?? '',
            uncertain: Boolean(it.uncertain),
          }))
        : []
      setOcrItems(extractedItems)
      if (extractedItems.length > 0) {
        setItemsSummary(formatItemsSummaryFromRows(extractedItems))
      } else if (data?.itemsSummary) {
        setItemsSummary(data.itemsSummary)
      }

      const confPct = Math.round((data?.overallConfidence || 0) * 100)
      setFeedback(
        `Local OCR finished in ${data?.processingMs || 0} ms (${confPct}% confidence, ${extractedItems.length} items). Review highlighted fields and confirm before submitting.`
      )
      setOcrHealth((prev) => ({ ...prev, status: 'UP' }))
    } catch (err) {
      setError(formatApiError(err, 'Local OCR scan failed. You can still enter bill details manually.'))
    } finally {
      setOcrScanning(false)
    }
  }

  const updateOcrItemField = (index, field, value) => {
    setOcrItems((prev) => {
      const next = prev.map((row, i) =>
        i === index ? { ...row, [field]: value, uncertain: false } : row
      )
      setItemsSummary(formatItemsSummaryFromRows(next))
      return next
    })
  }

  const removeOcrItem = (index) => {
    setOcrItems((prev) => {
      const next = prev.filter((_, i) => i !== index)
      setItemsSummary(formatItemsSummaryFromRows(next))
      return next
    })
  }

  const addOcrItemRow = () => {
    setOcrItems((prev) => [
      ...prev,
      { name: '', mrp: '', qty: '', rate: '', amount: '', uncertain: false },
    ])
  }

  const clearUploadForm = () => {
    const defaultShop = shopOptions[0] || DEFAULT_SHOP_OPTIONS[0]
    setBillDate(isoToDmy(today))
    setShopChoice(defaultShop)
    setVendorName(defaultShop)
    setCategoryChoice('GROCERIES')
    setCategory('GROCERIES')
    setCustomCategory('')
    setTotalAmount('')
    setPaymentSource('ALLOCATED')
    setItemsSummary('')
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
      previewObjectUrlRef.current = ''
    }
    setReceiptImage('')
    setReceiptFile(null)
    setReceiptSizeKb(0)
    setOcrResult(null)
    setOcrItems([])
    setOcrRawText('')
    setOcrBillNo('')
    setOcrUncertain({})
    setOcrConfirmed(false)
    setShowRawOcr(false)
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

    if (ocrResult && !ocrConfirmed) {
      setError('Please review the OCR-extracted fields and check the confirmation box before submitting.')
      return
    }

    setSubmitting(true)
    setCompressingImage(true)
    try {
      // Compress only when saving to database — OCR always runs on the original full-quality photo.
      let compressedForDb = receiptImage
      if (receiptFile) {
        compressedForDb = await prepareReceiptImage(receiptFile)
      }
      setCompressingImage(false)
      await billsApi.create({
        billDate: isoBillDate,
        vendorName: vendorName.trim(),
        category,
        customCategory: category === 'OTHER' ? customCategory.trim() : null,
        totalAmount: parsedAmount,
        paymentSource,
        itemsSummary: itemsSummary.trim() || null,
        ocrRawText: ocrRawText.trim() || null,
        billNumber: ocrBillNo.trim() || null,
        receiptImage: compressedForDb,
      })
      clearUploadForm()
      setFeedback('Bill compressed and submitted for admin verification.')
      await loadData()
    } catch (err) {
      const msg = formatApiError(err, 'Failed to submit bill')
      setError(msg)
      if (err?.status === 409 || /duplicate bill/i.test(msg)) {
        setDuplicateBillPopup(msg)
      }
    } finally {
      setCompressingImage(false)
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
      const verifiedCustomCat =
        inspectBill.category === 'OTHER' ? (inspectBill.customCategory || '').trim() : ''
      setInspectBill(null)
      setFeedback(`Bill from ${verifiedVendor} marked as ${nextStatus.toLowerCase()}.`)
      if (nextStatus === 'VERIFIED') {
        const missingShop =
          verifiedVendor &&
          !shops.some((s) => normalizeKey(s.name) === normalizeKey(verifiedVendor))
            ? verifiedVendor
            : ''
        const missingCat =
          verifiedCustomCat &&
          !customCategories.some((c) => normalizeKey(c.name) === normalizeKey(verifiedCustomCat))
            ? verifiedCustomCat
            : ''
        if (missingShop) setSuggestShopName(missingShop)
        if (missingCat) setSuggestCategoryName(missingCat)
      }
      await loadData()
    } catch (err) {
      setReviewError(formatApiError(err, 'Unable to update bill review status'))
    } finally {
      setReviewBusy(false)
    }
  }

  const handleQuickSaveShop = async (rawName) => {
    const trimmed = (rawName || '').trim()
    if (!trimmed) return
    setShopBusy(true)
    setError('')
    try {
      await billsApi.addShop(trimmed)
      setFeedback(`Saved "${trimmed}" to the Shop dropdown for future detection.`)
      setShopChoice(trimmed)
      setVendorName(trimmed)
      setOcrUncertain((prev) => ({ ...prev, vendorName: undefined }))
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to save shop'))
    } finally {
      setShopBusy(false)
    }
  }

  const handleQuickSaveCategory = async (rawName) => {
    const trimmed = (rawName || '').trim()
    if (!trimmed) return
    setShopBusy(true)
    setError('')
    try {
      await billsApi.addCategory(trimmed)
      setFeedback(`Saved "${trimmed}" to the Category dropdown for future detection.`)
      setCategoryChoice(`CUSTOM:${trimmed}`)
      setCategory('OTHER')
      setCustomCategory(trimmed)
      setOcrUncertain((prev) => ({ ...prev, category: undefined }))
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to save category'))
    } finally {
      setShopBusy(false)
    }
  }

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

  const handleAddCategory = async (event) => {
    event.preventDefault()
    const trimmed = newCategoryName.trim()
    if (!trimmed) return
    setShopBusy(true)
    setError('')
    try {
      await billsApi.addCategory(trimmed)
      setNewCategoryName('')
      setFeedback(`Added category "${trimmed}".`)
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to add category'))
    } finally {
      setShopBusy(false)
    }
  }

  const handleDeleteCategory = async (cat) => {
    setShopBusy(true)
    setError('')
    try {
      await billsApi.deleteCategory(cat.id)
      if (categoryChoice === `CUSTOM:${cat.name}`) {
        setCategoryChoice('GROCERIES')
        setCategory('GROCERIES')
        setCustomCategory('')
      }
      setFeedback(`Removed category "${cat.name}".`)
      await loadData()
    } catch (err) {
      setError(formatApiError(err, 'Unable to remove category'))
    } finally {
      setShopBusy(false)
    }
  }

  const canSaveTypedShop =
    isAdmin &&
    shopChoice === 'OTHER' &&
    vendorName.trim().length > 0 &&
    !shops.some((s) => normalizeKey(s.name) === normalizeKey(vendorName))

  const canSaveTypedCategory =
    isAdmin &&
    categoryChoice === 'OTHER' &&
    customCategory.trim().length > 0 &&
    !customCategories.some((c) => normalizeKey(c.name) === normalizeKey(customCategory)) &&
    !BILL_CATEGORIES.some((c) => normalizeKey(c.label) === normalizeKey(customCategory))

  return (
    <div className="stack-lg">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Billing</h1>
          <p className="page-subtitle">
            Upload receipt photos and verify submitted bills. Expense analytics and budgets are in the Expense section.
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
            <Button variant="secondary" onClick={() => setShopsModalOpen(true)}>
              <span>Manage Shops &amp; Categories</span>
            </Button>
          </div>
        )}
      </div>

      <Alert tone="error" onDismiss={() => setError('')}>
        {error}
      </Alert>
      <Alert tone="success" onDismiss={() => setFeedback('')}>
        {feedback}
      </Alert>

      {isAdmin && <KpiStrip items={kpiItems} />}

      <Card
        title="Upload Receipt / UPI Payment Proof"
        subtitle="Take a live receipt photo, choose from gallery, or upload a completed GPay/PhonePe/Paytm payment screenshot. Original quality is used for OCR and compressed only when saving."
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
              aria-label="Choose receipt image from device"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptSelected}
              style={{ display: 'none' }}
              aria-label="Capture live receipt photo with camera"
            />
            <div className="row-wrap" style={{ gap: '0.65rem' }}>
              <Button
                type="button"
                variant="secondary"
                disabled={compressingImage || submitting || ocrScanning}
                onClick={() => {
                  if (navigator.mediaDevices?.getUserMedia) {
                    setCameraModalOpen(true)
                  } else {
                    cameraInputRef.current?.click()
                  }
                }}
              >
                <Icon name="camera" size={16} />
                <span>Take Live Photo</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={compressingImage || submitting || ocrScanning}
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="receipt" size={16} />
                <span>{receiptImage ? 'Choose Another Photo' : 'Choose Photo *'}</span>
              </Button>
              {receiptFile && (
                <>
                  <select
                    className="select"
                    aria-label="OCR scan mode"
                    value={ocrMode}
                    onChange={(e) => setOcrMode(e.target.value)}
                    disabled={ocrScanning || submitting}
                    style={{ width: 'auto', minWidth: 120 }}
                  >
                    <option value="auto">Auto Detect</option>
                    <option value="printed">Printed Receipt</option>
                    <option value="handwriting">Stamp / Handwritten</option>
                  </select>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={compressingImage || ocrScanning || submitting}
                    onClick={handleScanReceipt}
                  >
                    {ocrScanning ? 'Scanning OCR...' : 'Scan Receipt (OCR)'}
                  </Button>
                </>
              )}
              {receiptImage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={compressingImage || submitting || ocrScanning}
                  onClick={clearUploadForm}
                >
                  Clear
                </Button>
              )}
              {ocrHealth && (
                <Badge
                  tone={
                    ocrHealth.status === 'UP'
                      ? 'success'
                      : ocrHealth.status === 'DISABLED'
                        ? 'neutral'
                        : 'info'
                  }
                >
                  {ocrHealth.status === 'UP'
                    ? 'OCR Ready'
                    : ocrHealth.status === 'DISABLED'
                      ? 'OCR Disabled'
                      : 'OCR Standby (Wakes on Scan)'}
                </Badge>
              )}
            </div>
            {(compressingImage || ocrScanning) && (
              <div
                className="row-wrap"
                style={{
                  gap: '0.5rem',
                  fontSize: 'var(--text-xs)',
                  color: 'var(--color-primary-text)',
                  fontWeight: 700,
                }}
              >
                <span className="spinner" aria-hidden="true" />
                <span>
                  {ocrScanning
                    ? 'Scanning receipt (typically 5–15s; ~30s if OCR is waking up)...'
                    : 'Compressing receipt image...'}
                </span>
              </div>
            )}
          </div>

          {receiptImage && (
            <div className="bill-preview-row">
              <img src={receiptImage} alt="Uploaded receipt preview" className="bill-preview-thumb" />
              <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                <div className="row-wrap" style={{ gap: '0.5rem' }}>
                  <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
                    Original attached ({receiptSizeKb >= 1024 ? `${(receiptSizeKb / 1024).toFixed(1)} MB` : `${receiptSizeKb} KB`} · compresses on submit)
                  </div>
                  {ocrResult && (
                    <>
                      <Badge tone={ocrResult.handwritingDetected ? 'warning' : 'info'}>
                        {ocrResult.receiptType}
                      </Badge>
                      <Badge tone={ocrResult.overallConfidence >= 0.8 ? 'success' : 'warning'}>
                        {Math.round((ocrResult.overallConfidence || 0) * 100)}% conf
                      </Badge>
                      {ocrResult.rotationAppliedDeg !== 0 && (
                        <Badge tone="neutral">Rotated {ocrResult.rotationAppliedDeg}°</Badge>
                      )}
                    </>
                  )}
                </div>
                <div className="field-hint">
                  {ocrResult
                    ? `Scanned with ${ocrResult.engineUsed} in ${ocrResult.processingMs} ms. Amber fields need double-checking before submit.`
                    : 'Click "Scan Receipt (OCR)" to auto-fill from the full-resolution photo, or enter fields manually.'}
                </div>
              </div>
            </div>
          )}

          {ocrResult?.warnings?.length > 0 && (
            <Alert tone="warning">
              {ocrResult.warnings.join(' ')}
            </Alert>
          )}

          <div className="grid-two-col">
            <div className="stack-sm">
              <div className={ocrUncertain.category ? 'ocr-field-uncertain' : ''}>
                <SelectField
                  label="Category *"
                  name="category"
                  value={categoryChoice}
                  onChange={(e) => {
                    const next = e.target.value
                    setCategoryChoice(next)
                    if (next.startsWith('CUSTOM:')) {
                      setCategory('OTHER')
                      setCustomCategory(next.slice(7))
                    } else if (next === 'OTHER') {
                      setCategory('OTHER')
                      setCustomCategory('')
                    } else {
                      setCategory(next)
                      setCustomCategory('')
                    }
                    setOcrUncertain((prev) => ({ ...prev, category: undefined }))
                  }}
                  hint={ocrUncertain.category}
                  required
                >
                  {BILL_CATEGORIES.filter((cat) => cat.value !== 'OTHER').map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                  {customCategories.map((cat) => (
                    <option key={`custom-${cat.id}`} value={`CUSTOM:${cat.name}`}>
                      {cat.name}
                    </option>
                  ))}
                  <option value="OTHER">Other (Enter category name)</option>
                </SelectField>
              </div>
              {categoryChoice === 'OTHER' && (
                <div className="stack-sm">
                  <InputField
                    label="Specify Category *"
                    name="customCategory"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="e.g., Cleaning Supplies, Vessels, Repair, Festival..."
                    maxLength={120}
                    required
                  />
                  {canSaveTypedCategory && (
                    <div className="row-wrap" style={{ justifyContent: 'space-between', gap: '0.4rem' }}>
                      <span className="field-hint">Not in category dropdown yet.</span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={shopBusy}
                        onClick={() => handleQuickSaveCategory(customCategory)}
                      >
                        {shopBusy ? 'Saving...' : `+ Add "${customCategory.trim()}" to Dropdown`}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="stack-sm">
              <div className={ocrUncertain.vendorName ? 'ocr-field-uncertain' : ''}>
                <SelectField
                  label="Shop Name *"
                  name="shopChoice"
                  value={shopChoice}
                  onChange={(e) => {
                    const next = e.target.value
                    setShopChoice(next)
                    setVendorName(next === 'OTHER' ? '' : next)
                    setOcrUncertain((prev) => ({ ...prev, vendorName: undefined }))
                  }}
                  hint={shopChoice !== 'OTHER' ? ocrUncertain.vendorName : undefined}
                  required
                >
                  {shopOptions.map((shop) => (
                    <option key={shop} value={shop}>
                      {shop}
                    </option>
                  ))}
                  <option value="OTHER">Other (Enter shop name)</option>
                </SelectField>
              </div>
              {shopChoice === 'OTHER' && (
                <div className="stack-sm">
                  <div className={ocrUncertain.vendorName ? 'ocr-field-uncertain' : ''}>
                    <InputField
                      label="Custom Shop Name *"
                      name="vendorName"
                      value={vendorName}
                      onChange={(e) => {
                        setVendorName(e.target.value)
                        setOcrUncertain((prev) => ({ ...prev, vendorName: undefined }))
                      }}
                      hint={ocrUncertain.vendorName}
                      placeholder="Enter shop name"
                      maxLength={160}
                      required
                    />
                  </div>
                  {canSaveTypedShop && (
                    <div className="row-wrap" style={{ justifyContent: 'space-between', gap: '0.4rem' }}>
                      <span className="field-hint">Not in shop dropdown yet.</span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={shopBusy}
                        onClick={() => handleQuickSaveShop(vendorName)}
                      >
                        {shopBusy ? 'Saving...' : `+ Add "${vendorName.trim()}" to Dropdown`}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid-two-col">
            <div className="grid-two-col" style={{ gap: 'var(--space-3)' }}>
              <div className={ocrUncertain.billDate ? 'ocr-field-uncertain' : ''}>
                <InputField
                  label="Bill Date (DD/MM/YYYY) *"
                  name="billDate"
                  type="text"
                  inputMode="numeric"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={billDate}
                  onChange={(e) => {
                    setBillDate(e.target.value)
                    setOcrUncertain((prev) => ({ ...prev, billDate: undefined }))
                  }}
                  hint={ocrUncertain.billDate}
                  required
                />
              </div>
              <div className={ocrUncertain.totalAmount ? 'ocr-field-uncertain' : ''}>
                <InputField
                  label="Total Amount (₹) *"
                  name="totalAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={totalAmount}
                  onChange={(e) => {
                    setTotalAmount(e.target.value)
                    setOcrUncertain((prev) => ({ ...prev, totalAmount: undefined }))
                  }}
                  hint={ocrUncertain.totalAmount}
                  placeholder="0.00"
                  required
                />
              </div>
            </div>
            <SelectField
              label="Paid With *"
              name="paymentSource"
              value={paymentSource}
              onChange={(e) => setPaymentSource(e.target.value)}
              required
            >
              <option value="ALLOCATED">Allocated Food Money</option>
              <option value="MEMBER_OWN">Own Money (Need Payback)</option>
            </SelectField>
          </div>

          {ocrItems.length > 0 && (
            <div className="ocr-items-box stack-sm">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                  Extracted Line Items ({ocrItems.length}) — Editable
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={addOcrItemRow}>
                  + Add Row
                </Button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="ocr-items-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th style={{ width: 80 }}>Qty</th>
                      <th style={{ width: 85 }}>Rate</th>
                      <th style={{ width: 95 }}>Amount (₹)</th>
                      <th style={{ width: 48 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {ocrItems.map((it, idx) => (
                      <tr key={idx} className={it.uncertain ? 'ocr-item-uncertain' : ''}>
                        <td>
                          <input
                            className="input"
                            value={it.name}
                            onChange={(e) => updateOcrItemField(idx, 'name', e.target.value)}
                            placeholder="Item name"
                            aria-label={`Item ${idx + 1} name`}
                          />
                        </td>
                        <td>
                          <input
                            className="input tabular-nums"
                            value={it.qty}
                            onChange={(e) => updateOcrItemField(idx, 'qty', e.target.value)}
                            placeholder="Qty"
                            aria-label={`Item ${idx + 1} quantity`}
                          />
                        </td>
                        <td>
                          <input
                            className="input tabular-nums"
                            value={it.rate}
                            onChange={(e) => updateOcrItemField(idx, 'rate', e.target.value)}
                            placeholder="Rate"
                            aria-label={`Item ${idx + 1} rate`}
                          />
                        </td>
                        <td>
                          <input
                            className="input tabular-nums"
                            value={it.amount}
                            onChange={(e) => updateOcrItemField(idx, 'amount', e.target.value)}
                            placeholder="Amt"
                            aria-label={`Item ${idx + 1} amount`}
                          />
                        </td>
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeOcrItem(idx)}
                            aria-label={`Remove item ${idx + 1}`}
                          >
                            ×
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {ocrRawText && (
            <div className="stack-sm">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span className="field-hint">OCR raw text will be saved with this bill for Admin review.</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowRawOcr((v) => !v)}
                >
                  {showRawOcr ? 'Hide Raw OCR Text' : 'Show Raw OCR Text'}
                </Button>
              </div>
              {showRawOcr && <pre className="bill-ocr-raw">{ocrRawText}</pre>}
            </div>
          )}

          {paymentSource === 'MEMBER_OWN' && (
            <Alert tone="warning">
              This bill will be recorded under your name as <strong>Own Money</strong>. Once the
              Admin verifies it, it will automatically appear in the <strong>Expense</strong>{' '}
              section so the Admin can track how much to pay you back.
            </Alert>
          )}

          <TextareaField
            label="Items Summary (Optional)"
            name="itemsSummary"
            value={itemsSummary}
            onChange={(e) => setItemsSummary(e.target.value)}
            placeholder="Key items purchased (e.g., Tomatoes 5kg, Onions 10kg, Atta 10kg)..."
            rows={2}
          />

          {ocrResult && (
            <label className="ocr-confirm-row">
              <input
                type="checkbox"
                checked={ocrConfirmed}
                onChange={(e) => setOcrConfirmed(e.target.checked)}
              />
              <span>
                I reviewed the OCR-extracted values (especially any highlighted fields) and confirm they match the receipt.
              </span>
            </label>
          )}

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <Button
              type="submit"
              disabled={submitting || compressingImage || ocrScanning || (Boolean(ocrResult) && !ocrConfirmed)}
            >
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
          className="no-print"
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
                        <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: '0.6rem', gap: '0.4rem' }}>
                          <div className="row-wrap" style={{ gap: '0.35rem' }}>
                            <Badge tone="neutral">{b.customCategory || b.categoryLabel || categoryLabel(b.category)}</Badge>
                            {billPaymentBadge(b)}
                          </div>
                          <strong className="tabular-nums" style={{ fontSize: 'var(--text-base)' }}>
                            {formatInr(b.totalAmount)}
                          </strong>
                        </div>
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

              <div className="desktop-only expense-table-no-scroll">
                <DataTable
                  rowKey={(b) => b.id}
                  rows={adminBills}
                  emptyIllustration="empty-plate"
                  emptyTitle="No bills match the current filter"
                  columns={[
                    {
                      key: 'billDate',
                      header: 'Date',
                      headerStyle: { width: '108px' },
                      render: (b) => (
                        <span className="tabular-nums" style={{ whiteSpace: 'nowrap', fontWeight: 600, fontSize: '0.82rem' }}>
                          {formatDmyDate(b.billDate)}
                        </span>
                      ),
                    },
                    {
                      key: 'vendorName',
                      header: 'Vendor / Category',
                      cellStyle: { minWidth: 0 },
                      render: (b) => (
                        <button
                          type="button"
                          className="expense-desc-trigger"
                          onClick={() => openInspectModal(b)}
                          title="Click to inspect full bill details"
                        >
                          <div className="expense-desc-title">{b.vendorName}</div>
                          <div className="expense-desc-sub">
                            {b.customCategory || b.categoryLabel || categoryLabel(b.category)} · View details
                          </div>
                        </button>
                      ),
                    },
                    {
                      key: 'uploadedByName',
                      header: 'Uploaded By / Source',
                      headerStyle: { width: '175px' },
                      render: (b) => (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.18rem', minWidth: 0 }}>
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: '0.82rem',
                              maxWidth: '100%',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {b.uploadedByName || '—'}
                          </span>
                          {billPaymentBadge(b)}
                        </div>
                      ),
                    },
                    {
                      key: 'totalAmount',
                      header: 'Amount',
                      align: 'right',
                      headerStyle: { width: '104px' },
                      render: (b) => (
                        <strong className="tabular-nums" style={{ whiteSpace: 'nowrap', fontSize: '0.86rem' }}>
                          {formatInr(b.totalAmount)}
                        </strong>
                      ),
                    },
                    {
                      key: 'status',
                      header: 'Status',
                      headerStyle: { width: '142px' },
                      cellStyle: { overflow: 'visible' },
                      render: (b) => billStatusBadge(b.status),
                    },
                    {
                      key: 'actions',
                      header: 'Actions',
                      align: 'right',
                      headerStyle: { width: '92px' },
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
                  description="Use Upload Receipt Photo above to submit your first grocery or utility bill."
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
                      <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: '0.6rem', gap: '0.4rem' }}>
                        <div className="row-wrap" style={{ gap: '0.35rem' }}>
                          <Badge tone="neutral">{b.customCategory || b.categoryLabel || categoryLabel(b.category)}</Badge>
                          {billPaymentBadge(b)}
                        </div>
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

            <div className="desktop-only expense-table-no-scroll">
              <DataTable
                rowKey={(b) => b.id}
                rows={myBills}
                emptyIllustration="empty-plate"
                emptyTitle="No bills uploaded yet"
                emptyDescription="Use Upload Receipt Photo above to submit your first grocery or utility bill."
                columns={[
                  {
                    key: 'billDate',
                    header: 'Date',
                    headerStyle: { width: '108px' },
                    render: (b) => (
                      <span className="tabular-nums" style={{ whiteSpace: 'nowrap', fontWeight: 600, fontSize: '0.82rem' }}>
                        {formatDmyDate(b.billDate)}
                      </span>
                    ),
                  },
                  {
                    key: 'vendorName',
                    header: 'Vendor / Category',
                    cellStyle: { minWidth: 0 },
                    render: (b) => (
                      <button
                        type="button"
                        className="expense-desc-trigger"
                        onClick={() => openInspectModal(b)}
                        title={b.adminNotes ? `Admin note: ${b.adminNotes}` : 'Click to view receipt details'}
                      >
                        <div className="expense-desc-title">{b.vendorName}</div>
                        <div className="expense-desc-sub">
                          {b.customCategory || b.categoryLabel || categoryLabel(b.category)}
                          {b.adminNotes ? ' · Has note' : ' · View details'}
                        </div>
                      </button>
                    ),
                  },
                  {
                    key: 'paymentSource',
                    header: 'Paid With',
                    headerStyle: { width: '140px' },
                    render: (b) => billPaymentBadge(b),
                  },
                  {
                    key: 'totalAmount',
                    header: 'Amount',
                    align: 'right',
                    headerStyle: { width: '104px' },
                    render: (b) => (
                      <strong className="tabular-nums" style={{ whiteSpace: 'nowrap', fontSize: '0.86rem' }}>
                        {formatInr(b.totalAmount)}
                      </strong>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    headerStyle: { width: '142px' },
                    cellStyle: { overflow: 'visible' },
                    render: (b) => billStatusBadge(b.status),
                  },
                  {
                    key: 'actions',
                    header: 'Receipt',
                    align: 'right',
                    headerStyle: { width: '84px' },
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
        title={
          inspectBill
            ? `${inspectBill.vendorName} · ${formatInr(inspectBill.totalAmount)}`
            : 'Bill Details'
        }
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
                <Badge tone="neutral">{inspectBill.customCategory || inspectBill.categoryLabel || categoryLabel(inspectBill.category)}</Badge>
                {billPaymentBadge(inspectBill)}
                {billStatusBadge(inspectBill.status)}
              </div>
              <span className="field-hint">
                Bill Date: {formatDmyDate(inspectBill.billDate)}
                {inspectBill.billNumber ? ` · Bill #${inspectBill.billNumber}` : ''}
                {inspectBill.createdAt
                  ? ` · Uploaded ${formatTimestamp(inspectBill.createdAt)}`
                  : ''}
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
                <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                  Extracted OCR Text
                </div>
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
        open={shopsModalOpen}
        title="Manage Shops & Categories"
        onClose={() => !shopBusy && setShopsModalOpen(false)}
        panelClassName="modal-panel-wide"
        footer={
          <Button variant="secondary" onClick={() => setShopsModalOpen(false)} disabled={shopBusy}>
            Close
          </Button>
        }
      >
        <div className="stack-lg">
          <div className="stack-md">
            <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Registered Shops</div>
            <form
              className="row-wrap"
              onSubmit={handleAddShop}
              style={{ alignItems: 'flex-end', gap: '0.5rem' }}
            >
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

          <div className="stack-md" style={{ borderTop: '1px solid var(--color-border-subtle)', paddingTop: '1rem' }}>
            <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Custom Categories</div>
            <form
              className="row-wrap"
              onSubmit={handleAddCategory}
              style={{ alignItems: 'flex-end', gap: '0.5rem' }}
            >
              <div style={{ flex: 1, minWidth: 180 }}>
                <InputField
                  label="New Category Name"
                  name="newCategoryName"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g., Cleaning Supplies, Water Can, Vessels"
                  maxLength={120}
                  required
                />
              </div>
              <Button type="submit" disabled={shopBusy || !newCategoryName.trim()}>
                {shopBusy ? 'Adding...' : 'Add Category'}
              </Button>
            </form>

            {customCategories.length === 0 ? (
              <div className="field-hint">
                No custom categories saved yet. Built-in categories stay in the dropdown; add extra reusable categories here.
              </div>
            ) : (
              <div className="stack-sm">
                {customCategories.map((cat) => (
                  <div key={cat.id} className="duty-person-row">
                    <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{cat.name}</span>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={shopBusy}
                      onClick={() => handleDeleteCategory(cat)}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(duplicateBillPopup)}
        centered
        compact
        title="Duplicate Bill Blocked"
        onClose={() => setDuplicateBillPopup('')}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setDuplicateBillPopup('')
                clearUploadForm()
              }}
            >
              Clear Form
            </Button>
            <Button variant="primary" onClick={() => setDuplicateBillPopup('')}>
              OK, Got It
            </Button>
          </>
        }
      >
        <div className="stack-sm">
          <Alert tone="error">{duplicateBillPopup}</Alert>
          <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            This bill cannot be submitted again while an existing record is still pending or
            verified.
          </p>
        </div>
      </Modal>

      <Modal
        open={Boolean(notBillPopup)}
        title="Verify Bill Photo"
        onClose={() => setNotBillPopup(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setNotBillPopup(null)}>
              Enter Manually Anyway
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setNotBillPopup(null)
                clearUploadForm()
                setTimeout(() => fileInputRef.current?.click(), 50)
              }}
            >
              Upload Valid Bill &amp; Scan
            </Button>
          </>
        }
      >
        <div className="stack-md">
          <Alert tone="warning">
            {notBillPopup?.reason ||
              'This image does not look like a bill or receipt. Please verify the bill and scan it again.'}
          </Alert>
          <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
            Please upload a clear photo of the actual purchase bill or receipt and click{' '}
            <strong>Scan Receipt (OCR)</strong> again. If this really is a bill, choose{' '}
            <strong>Enter Manually Anyway</strong> to fill in the details yourself.
          </p>
          {notBillPopup?.rawText && (
            <div className="stack-sm">
              <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                Detected Text Preview
              </div>
              <pre className="bill-ocr-raw">{notBillPopup.rawText.slice(0, 500)}</pre>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(suggestShopName || suggestCategoryName)}
        title="Save New Dropdown Option(s)?"
        onClose={() => {
          if (!shopBusy) {
            setSuggestShopName('')
            setSuggestCategoryName('')
          }
        }}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setSuggestShopName('')
                setSuggestCategoryName('')
              }}
              disabled={shopBusy}
            >
              Skip
            </Button>
            <Button
              variant="primary"
              disabled={shopBusy}
              onClick={async () => {
                setShopBusy(true)
                try {
                  const savedParts = []
                  if (suggestShopName) {
                    await billsApi.addShop(suggestShopName)
                    savedParts.push(`shop "${suggestShopName}"`)
                  }
                  if (suggestCategoryName) {
                    await billsApi.addCategory(suggestCategoryName)
                    savedParts.push(`category "${suggestCategoryName}"`)
                  }
                  setFeedback(`Saved ${savedParts.join(' and ')} to Billing dropdowns.`)
                  setSuggestShopName('')
                  setSuggestCategoryName('')
                  await loadData()
                } catch (err) {
                  setError(formatApiError(err, 'Unable to save dropdown option'))
                } finally {
                  setShopBusy(false)
                }
              }}
            >
              {shopBusy ? 'Saving...' : 'Save to Dropdown'}
            </Button>
          </>
        }
      >
        <div className="stack-sm" style={{ fontSize: 'var(--text-sm)' }}>
          {suggestShopName && (
            <p style={{ margin: 0 }}>
              Add shop <strong>{suggestShopName}</strong> to the Shop dropdown for future OCR matching?
            </p>
          )}
          {suggestCategoryName && (
            <p style={{ margin: 0 }}>
              Add category <strong>{suggestCategoryName}</strong> to the Category dropdown for future detection?
            </p>
          )}
        </div>
      </Modal>

      <LiveCameraModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(file) => applyReceiptFile(file, 'captured')}
        onFallbackNative={() => cameraInputRef.current?.click()}
      />
    </div>
  )
}
