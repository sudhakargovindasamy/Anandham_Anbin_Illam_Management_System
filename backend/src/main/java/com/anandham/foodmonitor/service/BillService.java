package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.BillAnalyticsDto;
import com.anandham.foodmonitor.dto.BillRecordDto;
import com.anandham.foodmonitor.dto.CreateBillRequest;
import com.anandham.foodmonitor.dto.ReviewBillRequest;
import com.anandham.foodmonitor.dto.StorageStatusDto;
import com.anandham.foodmonitor.entity.BillCategory;
import com.anandham.foodmonitor.entity.BillReceiptImage;
import com.anandham.foodmonitor.entity.BillRecord;
import com.anandham.foodmonitor.entity.BillStatus;
import com.anandham.foodmonitor.entity.ExpenseEntry;
import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.BusinessConflictException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.BillReceiptImageRepository;
import com.anandham.foodmonitor.repository.BillRecordRepository;
import com.anandham.foodmonitor.repository.ExpenseEntryRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import jakarta.persistence.criteria.Predicate;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BillService {

    private static final long STORAGE_ALERT_THRESHOLD_MB = 450L;
    private static final long STORAGE_LIMIT_MB = 500L;
    private static final int MAX_RECEIPT_DATA_URI_LENGTH = 600_000;
    private static final List<String> ALLOWED_IMAGE_PREFIXES = List.of(
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,");

    private final BillRecordRepository billRecordRepository;
    private final BillReceiptImageRepository billReceiptImageRepository;
    private final ExpenseEntryRepository expenseEntryRepository;
    private final CurrentUserService currentUserService;
    private final DtoMapper dtoMapper;
    private final JdbcTemplate jdbcTemplate;

    public BillService(
            BillRecordRepository billRecordRepository,
            BillReceiptImageRepository billReceiptImageRepository,
            ExpenseEntryRepository expenseEntryRepository,
            CurrentUserService currentUserService,
            DtoMapper dtoMapper,
            JdbcTemplate jdbcTemplate) {
        this.billRecordRepository = billRecordRepository;
        this.billReceiptImageRepository = billReceiptImageRepository;
        this.expenseEntryRepository = expenseEntryRepository;
        this.currentUserService = currentUserService;
        this.dtoMapper = dtoMapper;
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional
    public BillRecordDto createBill(CreateBillRequest request) {
        User current = currentUserService.requireCurrentUser();

        String normalizedImage = normalizeReceiptImage(request.receiptImage());
        if (normalizedImage == null) {
            throw new BadRequestException("Receipt photo is required when submitting a bill");
        }

        String normalizedCustomCategory = trimToNull(request.customCategory());
        if (request.category() == BillCategory.OTHER && normalizedCustomCategory == null) {
            throw new BadRequestException("Please specify the category name when selecting Other");
        }

        BigDecimal normalizedAmount = request.totalAmount().setScale(2, RoundingMode.HALF_UP);
        String trimmedVendor = request.vendorName().trim();
        String normalizedBillNumber = trimToNull(request.billNumber());
        String imageHash = computeReceiptImageHash(normalizedImage);

        ensureNotDuplicateBill(
                request.billDate(),
                trimmedVendor,
                normalizedAmount,
                normalizedBillNumber,
                imageHash);

        BillRecord bill = new BillRecord();
        bill.setUploadedByUser(current);
        bill.setUploadedByMember(current.getMember());
        bill.setBillDate(request.billDate());
        bill.setVendorName(trimmedVendor);
        bill.setCategory(request.category());
        bill.setCustomCategory(request.category() == BillCategory.OTHER ? normalizedCustomCategory : null);
        bill.setTotalAmount(normalizedAmount);
        bill.setItemsSummary(trimToNull(request.itemsSummary()));
        bill.setOcrRawText(trimToNull(request.ocrRawText()));
        bill.setReceiptImage(null);
        bill.setReceiptImageHash(imageHash);
        bill.setBillNumber(normalizedBillNumber);
        bill.setStatus(BillStatus.PENDING_REVIEW);
        bill.setPaymentSource(request.paymentSource() != null
                ? request.paymentSource()
                : ExpensePaymentSource.ALLOCATED);

        BillRecord saved = billRecordRepository.saveAndFlush(bill);
        BillReceiptImage storedImage = new BillReceiptImage();
        storedImage.setBill(saved);
        storedImage.setReceiptImage(normalizedImage);
        storedImage.setSizeBytes(normalizedImage.length());
        billReceiptImageRepository.saveAndFlush(storedImage);

        return dtoMapper.toBillRecordDto(saved, normalizedImage);
    }

    @Transactional(readOnly = true)
    public List<BillRecordDto> getMyBills() {
        User current = currentUserService.requireCurrentUser();
        List<BillRecord> bills = billRecordRepository.findByUploadedByUserIdOrderByBillDateDescCreatedAtDesc(current.getId());
        return mapWithDedicatedImages(bills);
    }

    @Transactional(readOnly = true)
    public List<BillRecordDto> listBills(String month, BillCategory category, BillStatus status) {
        YearMonth parsedMonth = parseOptionalMonth(month);

        Specification<BillRecord> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (parsedMonth != null) {
                predicates.add(cb.between(
                        root.get("billDate"),
                        parsedMonth.atDay(1),
                        parsedMonth.atEndOfMonth()));
            }
            if (category != null) {
                predicates.add(cb.equal(root.get("category"), category));
            }
            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };

        Sort sort = Sort.by(Sort.Order.desc("billDate"), Sort.Order.desc("createdAt"));
        return mapWithDedicatedImages(billRecordRepository.findAll(spec, sort));
    }

    private List<BillRecordDto> mapWithDedicatedImages(List<BillRecord> bills) {
        if (bills.isEmpty()) {
            return List.of();
        }
        List<Long> ids = bills.stream().map(BillRecord::getId).toList();
        Map<Long, String> imageByBillId = new java.util.HashMap<>();
        for (BillReceiptImage img : billReceiptImageRepository.findByBillIdIn(ids)) {
            imageByBillId.put(img.getBill().getId(), img.getReceiptImage());
        }
        return bills.stream()
                .map(bill -> dtoMapper.toBillRecordDto(
                        bill,
                        imageByBillId.getOrDefault(bill.getId(), bill.getReceiptImage())))
                .toList();
    }

    @Transactional
    public BillRecordDto reviewBill(Long id, ReviewBillRequest request) {
        User admin = currentUserService.requireCurrentUser();
        if (request.status() != BillStatus.VERIFIED && request.status() != BillStatus.REJECTED) {
            throw new BadRequestException("Review status must be VERIFIED or REJECTED");
        }

        BillRecord bill = billRecordRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Bill record not found"));

        bill.setStatus(request.status());
        bill.setAdminNotes(trimToNull(request.adminNotes()));
        bill.setReviewedByUser(admin);
        bill.setReviewedAt(Instant.now());

        syncBillExpenseEntry(bill, admin);

        return dtoMapper.toBillRecordDto(billRecordRepository.saveAndFlush(bill));
    }

    private void syncBillExpenseEntry(BillRecord bill, User admin) {
        if (bill.getStatus() == BillStatus.VERIFIED) {
            ExpenseEntry entry = bill.getExpenseEntry();
            if (entry == null) {
                entry = new ExpenseEntry();
                entry.setCreatedByUser(admin);
            }
            String categoryLabel = bill.getCategory() == BillCategory.OTHER
                    && bill.getCustomCategory() != null
                    && !bill.getCustomCategory().isBlank()
                    ? bill.getCustomCategory()
                    : bill.getCategory().getLabel();
            String title = bill.getVendorName() + " (" + categoryLabel + ")";
            if (title.length() > 180) {
                title = title.substring(0, 180);
            }

            entry.setExpenseDate(bill.getBillDate());
            entry.setExpenseMonth(YearMonth.from(bill.getBillDate()).toString());
            entry.setTitle(title);
            entry.setAmount(bill.getTotalAmount().setScale(2, RoundingMode.HALF_UP));
            entry.setNotes(trimToNull(bill.getItemsSummary() != null ? bill.getItemsSummary() : bill.getAdminNotes()));
            entry.setUpdatedByUser(admin);

            boolean isMemberOwn = bill.getPaymentSource() == ExpensePaymentSource.MEMBER_OWN
                    && bill.getUploadedByMember() != null;
            if (isMemberOwn) {
                entry.setPaymentSource(ExpensePaymentSource.MEMBER_OWN);
                entry.setPaidByMember(bill.getUploadedByMember());
            } else {
                if (entry.getId() != null && entry.isReimbursed()) {
                    throw new BusinessConflictException(
                            "Cannot change this bill from Own Money because the member has already been marked as Paid.");
                }
                entry.setPaymentSource(ExpensePaymentSource.ALLOCATED);
                entry.setPaidByMember(null);
                entry.setReimbursed(false);
                entry.setReimbursedAt(null);
            }
            bill.setExpenseEntry(expenseEntryRepository.saveAndFlush(entry));
        } else if (bill.getStatus() == BillStatus.REJECTED && bill.getExpenseEntry() != null) {
            if (bill.getExpenseEntry().isReimbursed()) {
                throw new BusinessConflictException(
                        "Cannot reject this bill because the member has already been marked as Paid.");
            }
            ExpenseEntry linked = bill.getExpenseEntry();
            bill.setExpenseEntry(null);
            billRecordRepository.saveAndFlush(bill);
            expenseEntryRepository.delete(linked);
        }
    }

    @Transactional(readOnly = true)
    public BillAnalyticsDto getAnalytics(String month) {
        YearMonth targetMonth = month != null && !month.isBlank()
                ? parseOptionalMonth(month)
                : YearMonth.now();

        LocalDate start = targetMonth.atDay(1);
        LocalDate end = targetMonth.atEndOfMonth();
        List<BillRecord> monthBills = billRecordRepository
                .findByBillDateBetweenOrderByBillDateDescCreatedAtDesc(start, end);

        long verifiedCount = 0;
        long pendingCount = 0;
        long rejectedCount = 0;
        BigDecimal verifiedTotal = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        Map<BillCategory, BigDecimal> categoryAmounts = new EnumMap<>(BillCategory.class);
        Map<BillCategory, Long> categoryCounts = new EnumMap<>(BillCategory.class);
        for (BillCategory cat : BillCategory.values()) {
            categoryAmounts.put(cat, BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
            categoryCounts.put(cat, 0L);
        }

        Map<LocalDate, BigDecimal> dailyAmounts = new TreeMap<>();
        Map<LocalDate, Long> dailyCounts = new TreeMap<>();

        for (BillRecord bill : monthBills) {
            switch (bill.getStatus()) {
                case VERIFIED -> {
                    verifiedCount++;
                    BigDecimal amt = bill.getTotalAmount();
                    verifiedTotal = verifiedTotal.add(amt);
                    categoryAmounts.put(bill.getCategory(), categoryAmounts.get(bill.getCategory()).add(amt));
                    categoryCounts.put(bill.getCategory(), categoryCounts.get(bill.getCategory()) + 1);
                    dailyAmounts.merge(bill.getBillDate(), amt, BigDecimal::add);
                    dailyCounts.merge(bill.getBillDate(), 1L, Long::sum);
                }
                case PENDING_REVIEW -> pendingCount++;
                case REJECTED -> rejectedCount++;
            }
        }

        LocalDate today = LocalDate.now();
        BigDecimal todayTotal;
        if (!today.isBefore(start) && !today.isAfter(end)) {
            todayTotal = dailyAmounts.getOrDefault(today, BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        } else {
            todayTotal = billRecordRepository.findByBillDateAndStatus(today, BillStatus.VERIFIED)
                    .stream()
                    .map(BillRecord::getTotalAmount)
                    .reduce(BigDecimal.ZERO, BigDecimal::add)
                    .setScale(2, RoundingMode.HALF_UP);
        }

        final BigDecimal denominator = verifiedTotal;
        List<BillAnalyticsDto.CategoryBreakdown> categories = new ArrayList<>();
        for (BillCategory cat : BillCategory.values()) {
            BigDecimal amount = categoryAmounts.get(cat);
            long count = categoryCounts.get(cat);
            double percentage = denominator.compareTo(BigDecimal.ZERO) > 0
                    ? amount.multiply(BigDecimal.valueOf(100))
                            .divide(denominator, 1, RoundingMode.HALF_UP)
                            .doubleValue()
                    : 0.0;
            categories.add(new BillAnalyticsDto.CategoryBreakdown(
                    cat,
                    cat.getLabel(),
                    amount,
                    count,
                    percentage));
        }
        categories.sort(Comparator.comparing(BillAnalyticsDto.CategoryBreakdown::totalAmount).reversed());

        List<BillAnalyticsDto.DailyTotal> dailyTotals = dailyAmounts.entrySet().stream()
                .map(entry -> new BillAnalyticsDto.DailyTotal(
                        entry.getKey(),
                        entry.getValue().setScale(2, RoundingMode.HALF_UP),
                        dailyCounts.getOrDefault(entry.getKey(), 0L)))
                .toList();

        return new BillAnalyticsDto(
                targetMonth.toString(),
                verifiedTotal,
                verifiedTotal,
                todayTotal,
                verifiedCount,
                pendingCount,
                rejectedCount,
                categories,
                dailyTotals);
    }

    private YearMonth parseOptionalMonth(String month) {
        if (month == null || month.isBlank()) {
            return null;
        }
        try {
            return YearMonth.parse(month.trim());
        } catch (DateTimeParseException ex) {
            throw new BadRequestException("Invalid month format. Expected YYYY-MM");
        }
    }

    private String normalizeReceiptImage(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.length() > MAX_RECEIPT_DATA_URI_LENGTH) {
            throw new BadRequestException("Receipt image is too large (max ~400 KB after compression)");
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        String matchedPrefix = ALLOWED_IMAGE_PREFIXES.stream()
                .filter(lower::startsWith)
                .findFirst()
                .orElseThrow(() -> new BadRequestException(
                        "Unsupported receipt image format. Upload a JPEG, PNG, or WebP photo."));
        String canonicalPrefix = matchedPrefix.equals("data:image/jpg;base64,")
                ? "data:image/jpeg;base64,"
                : matchedPrefix;
        String base64Part = trimmed.substring(matchedPrefix.length());
        if (base64Part.isEmpty()) {
            throw new BadRequestException("Receipt image data is empty");
        }
        try {
            Base64.getDecoder().decode(base64Part);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Receipt image contains invalid base64 data");
        }
        return canonicalPrefix + base64Part;
    }

    @Transactional(readOnly = true)
    public StorageStatusDto getStorageStatus() {
        long usedBytes = 0L;
        try {
            Long result = jdbcTemplate.queryForObject("SELECT pg_database_size(current_database())", Long.class);
            if (result != null && result >= 0L) {
                usedBytes = result;
            }
        } catch (Exception ignored) {
            // Non-PostgreSQL test databases (e.g., H2) do not support pg_database_size
        }
        double usedMb = Math.round((usedBytes / (1024.0 * 1024.0)) * 100.0) / 100.0;
        boolean alertTriggered = usedMb >= STORAGE_ALERT_THRESHOLD_MB;
        return new StorageStatusDto(usedBytes, usedMb, STORAGE_ALERT_THRESHOLD_MB, STORAGE_LIMIT_MB, alertTriggered);
    }

    @Transactional
    public int cleanupReceiptImagesForMonth(String month) {
        if (month == null || month.isBlank()) {
            LocalDate firstOfCurrentMonth = LocalDate.now().withDayOfMonth(1);
            int dedicated = billReceiptImageRepository.deleteByBillDateBefore(firstOfCurrentMonth);
            int legacy = billRecordRepository.clearReceiptImagesBefore(firstOfCurrentMonth);
            return dedicated + legacy;
        }
        YearMonth parsedMonth = parseOptionalMonth(month);
        int dedicated = billReceiptImageRepository.deleteByBillDateBetween(parsedMonth.atDay(1), parsedMonth.atEndOfMonth());
        int legacy = billRecordRepository.clearReceiptImagesInRange(parsedMonth.atDay(1), parsedMonth.atEndOfMonth());
        return dedicated + legacy;
    }

    @Transactional
    public int purgeBillsOlderThanMonths(int months) {
        LocalDate cutoff = LocalDate.now().minusMonths(Math.max(1, months));
        billReceiptImageRepository.deleteByBillDateBefore(cutoff);
        return billRecordRepository.deleteBillsBefore(cutoff);
    }

    @Transactional
    public int cleanupByDateRange(LocalDate fromDate, LocalDate toDate, String mode) {
        if (fromDate == null || toDate == null) {
            throw new BadRequestException("Both fromDate and toDate are required");
        }
        if (fromDate.isAfter(toDate)) {
            throw new BadRequestException("fromDate cannot be after toDate");
        }
        if ("BILLS".equalsIgnoreCase(mode)) {
            billReceiptImageRepository.deleteByBillDateBetween(fromDate, toDate);
            return billRecordRepository.deleteBillsInRange(fromDate, toDate);
        }
        int dedicated = billReceiptImageRepository.deleteByBillDateBetween(fromDate, toDate);
        int legacy = billRecordRepository.clearReceiptImagesInRange(fromDate, toDate);
        return dedicated + legacy;
    }

    private void ensureNotDuplicateBill(
            LocalDate billDate,
            String vendorName,
            BigDecimal totalAmount,
            String billNumber,
            String imageHash) {
        // Layer 1: Exact receipt photo hash match (blocks re-uploading the same image).
        List<BillRecord> hashMatches = billRecordRepository
                .findByReceiptImageHashAndStatusNot(imageHash, BillStatus.REJECTED);
        if (!hashMatches.isEmpty()) {
            BillRecord existing = hashMatches.get(0);
            throw new BusinessConflictException(
                    "Duplicate bill blocked: this exact receipt photo was already uploaded on "
                            + existing.getBillDate()
                            + " for " + existing.getVendorName()
                            + " (₹" + existing.getTotalAmount()
                            + ", status: " + existing.getStatus() + ").");
        }

        String vendorKey = normalizeLookupKey(vendorName);
        String billNoKey = normalizeLookupKey(billNumber);
        List<BillRecord> sameDayBills = billRecordRepository
                .findByBillDateAndStatusNot(billDate, BillStatus.REJECTED);

        for (BillRecord existing : sameDayBills) {
            String existingVendorKey = normalizeLookupKey(existing.getVendorName());
            if (!existingVendorKey.equals(vendorKey)) {
                continue;
            }
            // Layer 2: Same shop + same date + same bill number.
            if (!billNoKey.isEmpty() && billNoKey.equals(normalizeLookupKey(existing.getBillNumber()))) {
                throw new BusinessConflictException(
                        "Duplicate bill blocked: Bill #" + billNumber
                                + " from " + existing.getVendorName()
                                + " on " + billDate
                                + " was already submitted (status: " + existing.getStatus() + ").");
            }
            // Layer 3: Same shop + same date + exact same total amount (catches new photo of same paper receipt).
            if (existing.getTotalAmount() != null
                    && existing.getTotalAmount().compareTo(totalAmount) == 0) {
                throw new BusinessConflictException(
                        "Duplicate bill blocked: a bill from " + existing.getVendorName()
                                + " on " + billDate
                                + " for ₹" + totalAmount
                                + " already exists (status: " + existing.getStatus() + ").");
            }
        }
    }

    private String computeReceiptImageHash(String dataUri) {
        int commaIdx = dataUri.indexOf(',');
        String base64Part = commaIdx >= 0 ? dataUri.substring(commaIdx + 1) : dataUri;
        byte[] decoded = Base64.getDecoder().decode(base64Part);
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(decoded));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 digest unavailable", ex);
        }
    }

    private String normalizeLookupKey(String value) {
        if (value == null) {
            return "";
        }
        return value.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
