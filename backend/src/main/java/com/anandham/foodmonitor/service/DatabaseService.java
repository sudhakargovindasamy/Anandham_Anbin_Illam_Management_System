package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.DatabaseCleanupRequest;
import com.anandham.foodmonitor.dto.DatabaseOverviewDto;
import com.anandham.foodmonitor.dto.DatabaseOverviewDto.TableStatDto;
import com.anandham.foodmonitor.dto.StorageStatusDto;
import com.anandham.foodmonitor.exception.BadRequestException;
import jakarta.persistence.EntityManager;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DatabaseService {

    private static final Logger log = LoggerFactory.getLogger(DatabaseService.class);

    private final BillService billService;
    private final ExpenseService expenseService;
    private final EntityManager entityManager;
    private final DataSource dataSource;

    public DatabaseService(
            BillService billService,
            ExpenseService expenseService,
            EntityManager entityManager,
            DataSource dataSource) {
        this.billService = billService;
        this.expenseService = expenseService;
        this.entityManager = entityManager;
        this.dataSource = dataSource;
    }

    @Transactional(readOnly = true)
    public DatabaseOverviewDto getOverview() {
        StorageStatusDto storage = billService.getStorageStatus();

        long receiptImages = count("SELECT COUNT(r) FROM BillReceiptImage r")
                + count("SELECT COUNT(b) FROM BillRecord b WHERE b.receiptImage IS NOT NULL");
        long bills = count("SELECT COUNT(b) FROM BillRecord b");
        long expenseEntries = count("SELECT COUNT(e) FROM ExpenseEntry e");
        long expenseBudgets = count("SELECT COUNT(b) FROM ExpenseBudget b");
        long monthlySummaries = count("SELECT COUNT(m) FROM MonthlyExpenseSummary m");
        long stories = count("SELECT COUNT(s) FROM MemberStory s");
        long notifications = count("SELECT COUNT(n) FROM Notification n");
        long history = count("SELECT COUNT(h) FROM AssignmentHistory h");
        long signupRequests = count("SELECT COUNT(s) FROM SignupRequest s");
        long members = count("SELECT COUNT(m) FROM Member m");
        long foodRecords = count("SELECT COUNT(f) FROM FoodRecord f");

        List<TableStatDto> tables = List.of(
                new TableStatDto("RECEIPTS", "Receipt Photos", receiptImages,
                        "Compressed receipt images attached to bills (largest storage consumer)", true),
                new TableStatDto("BILLS", "Bill Records", bills,
                        "Uploaded bill metadata and verification history", true),
                new TableStatDto("EXPENSE_ENTRIES", "Expense Entries", expenseEntries,
                        "Food expense ledger entries (allocated & member own money)", true),
                new TableStatDto("EXPENSE_BUDGETS", "Expense Budgets", expenseBudgets,
                        "Monthly food budget allocation records", false),
                new TableStatDto("MONTHLY_EXPENSE_SUMMARIES", "Monthly Expense Summaries", monthlySummaries,
                        "Permanent archived monthly totals & breakdowns (protected)", false),
                new TableStatDto("STORIES", "Member Stories", stories,
                        "Uploaded hostel photos / stories (including expired ones)", true),
                new TableStatDto("NOTIFICATIONS", "Notifications", notifications,
                        "In-app and reminder notification logs", true),
                new TableStatDto("HISTORY", "Assignment History", history,
                        "Audit log of cooking & cleaning rotations", true),
                new TableStatDto("SIGNUP_REQUESTS", "Sign-Up Requests", signupRequests,
                        "Submitted member registration requests", false),
                new TableStatDto("FOOD_RECORDS", "Daily Food Records", foodRecords,
                        "Daily menu and food records", false),
                new TableStatDto("MEMBERS", "Members", members,
                        "Hostel member directory (protected)", false));

        return new DatabaseOverviewDto(storage, tables);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> previewCleanup(DatabaseCleanupRequest request) {
        String target = normalizeTarget(request.target());

        if ("EXPIRED_STORIES".equals(target)) {
            long expired = countWithInstant(
                    "SELECT COUNT(s) FROM MemberStory s WHERE s.expiresAt < :now",
                    "now", Instant.now());
            return Map.of("target", target, "matchingCount", expired, "breakdown", Map.of("STORIES", expired));
        }

        DateBounds bounds = validateDateBounds(request);
        Map<String, Long> breakdown = new LinkedHashMap<>();

        if ("ALL_OLD".equals(target)) {
            long receipts = countReceiptsInRange(bounds.fromDate(), bounds.toDate());
            long bills = countBetweenDate("SELECT COUNT(b) FROM BillRecord b WHERE b.billDate BETWEEN :start AND :end", bounds);
            long expenses = countBetweenDate("SELECT COUNT(e) FROM ExpenseEntry e WHERE e.expenseDate BETWEEN :start AND :end", bounds);
            long stories = countBetweenInstant("SELECT COUNT(s) FROM MemberStory s WHERE s.createdAt BETWEEN :start AND :end", bounds);
            long notifications = countBetweenInstant("SELECT COUNT(n) FROM Notification n WHERE n.createdAt BETWEEN :start AND :end", bounds);
            long history = countBetweenDate("SELECT COUNT(h) FROM AssignmentHistory h WHERE h.assignmentDate BETWEEN :start AND :end", bounds);
            breakdown.put("RECEIPTS", receipts);
            breakdown.put("BILLS", bills);
            breakdown.put("EXPENSE_ENTRIES", expenses);
            breakdown.put("STORIES", stories);
            breakdown.put("NOTIFICATIONS", notifications);
            breakdown.put("HISTORY", history);
            long total = bills + expenses + stories + notifications + history;
            return Map.of("target", target, "matchingCount", total, "breakdown", breakdown);
        }

        long matched = switch (target) {
            case "RECEIPTS" -> countReceiptsInRange(bounds.fromDate(), bounds.toDate());
            case "BILLS" -> countBetweenDate("SELECT COUNT(b) FROM BillRecord b WHERE b.billDate BETWEEN :start AND :end", bounds);
            case "EXPENSE_ENTRIES" -> countBetweenDate("SELECT COUNT(e) FROM ExpenseEntry e WHERE e.expenseDate BETWEEN :start AND :end", bounds);
            case "NOTIFICATIONS" -> countBetweenInstant("SELECT COUNT(n) FROM Notification n WHERE n.createdAt BETWEEN :start AND :end", bounds);
            case "HISTORY" -> countBetweenDate("SELECT COUNT(h) FROM AssignmentHistory h WHERE h.assignmentDate BETWEEN :start AND :end", bounds);
            case "STORIES" -> countBetweenInstant("SELECT COUNT(s) FROM MemberStory s WHERE s.createdAt BETWEEN :start AND :end", bounds);
            default -> throw new BadRequestException("Unsupported cleanup target: " + target);
        };
        breakdown.put(target, matched);
        return Map.of("target", target, "matchingCount", matched, "breakdown", breakdown);
    }

    @Transactional
    public int cleanup(DatabaseCleanupRequest request) {
        String target = normalizeTarget(request.target());

        if ("EXPIRED_STORIES".equals(target)) {
            return entityManager.createQuery("DELETE FROM MemberStory s WHERE s.expiresAt < :now")
                    .setParameter("now", Instant.now())
                    .executeUpdate();
        }

        DateBounds bounds = validateDateBounds(request);

        return switch (target) {
            case "RECEIPTS" -> billService.cleanupByDateRange(bounds.fromDate(), bounds.toDate(), "RECEIPTS");
            case "BILLS" -> {
                archiveMonthsInRange(bounds.fromDate(), bounds.toDate());
                yield billService.cleanupByDateRange(bounds.fromDate(), bounds.toDate(), "BILLS");
            }
            case "EXPENSE_ENTRIES" -> {
                archiveMonthsInRange(bounds.fromDate(), bounds.toDate());
                yield deleteExpensesInRange(bounds.fromDate(), bounds.toDate());
            }
            case "NOTIFICATIONS" -> deleteNotificationsInRange(bounds);
            case "HISTORY" -> deleteHistoryInRange(bounds.fromDate(), bounds.toDate());
            case "STORIES" -> deleteStoriesInRange(bounds);
            case "ALL_OLD" -> {
                archiveMonthsInRange(bounds.fromDate(), bounds.toDate());
                int bills = billService.cleanupByDateRange(bounds.fromDate(), bounds.toDate(), "BILLS");
                int expenses = deleteExpensesInRange(bounds.fromDate(), bounds.toDate());
                int stories = deleteStoriesInRange(bounds);
                int notifications = deleteNotificationsInRange(bounds);
                int history = deleteHistoryInRange(bounds.fromDate(), bounds.toDate());
                yield bills + expenses + stories + notifications + history;
            }
            default -> throw new BadRequestException("Unsupported cleanup target: " + target);
        };
    }

    private void archiveMonthsInRange(LocalDate fromDate, LocalDate toDate) {
        YearMonth cursor = YearMonth.from(fromDate);
        YearMonth end = YearMonth.from(toDate);
        while (!cursor.isAfter(end)) {
            expenseService.archiveMonthSummary(cursor.toString(), "BEFORE_CLEANUP");
            cursor = cursor.plusMonths(1);
        }
    }

    /**
     * Reclaims dead tuple disk space in PostgreSQL after DELETE so pg_database_size reflects the freed space.
     * Runs outside any transaction block because PostgreSQL forbids VACUUM inside a transaction.
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public boolean reclaimSpaceForTarget(String rawTarget) {
        String target = normalizeTarget(rawTarget);
        List<String> tableNames = switch (target) {
            case "RECEIPTS" -> List.of("bill_receipt_images", "bill_records");
            case "BILLS" -> List.of("bill_receipt_images", "bill_records");
            case "EXPENSE_ENTRIES" -> List.of("bill_records", "expense_entries");
            case "NOTIFICATIONS" -> List.of("notifications");
            case "HISTORY" -> List.of("assignment_history");
            case "STORIES", "EXPIRED_STORIES" -> List.of("member_stories");
            case "ALL_OLD" -> List.of(
                    "bill_receipt_images",
                    "bill_records",
                    "expense_entries",
                    "member_stories",
                    "notifications",
                    "assignment_history");
            default -> List.of();
        };

        if (tableNames.isEmpty()) {
            return false;
        }

        boolean reclaimed = false;
        try (Connection conn = dataSource.getConnection()) {
            String product = conn.getMetaData().getDatabaseProductName();
            if (product == null || !product.toLowerCase(Locale.ROOT).contains("postgres")) {
                return false;
            }
            boolean prevAutoCommit = conn.getAutoCommit();
            conn.setAutoCommit(true);
            try (Statement stmt = conn.createStatement()) {
                for (String table : tableNames) {
                    try {
                        stmt.execute("VACUUM FULL ANALYZE " + table);
                        reclaimed = true;
                    } catch (Exception ex) {
                        log.warn("VACUUM FULL failed on {}, falling back to VACUUM ANALYZE: {}", table, ex.getMessage());
                        try {
                            stmt.execute("VACUUM (ANALYZE) " + table);
                            reclaimed = true;
                        } catch (Exception fallbackEx) {
                            log.warn("VACUUM ANALYZE failed on {}: {}", table, fallbackEx.getMessage());
                        }
                    }
                }
            } finally {
                try {
                    conn.setAutoCommit(prevAutoCommit);
                } catch (Exception ignored) {
                    // Connection pool will reset on return
                }
            }
        } catch (Exception ex) {
            log.warn("Unable to reclaim space after cleanup: {}", ex.getMessage());
        }
        return reclaimed;
    }

    @Transactional(readOnly = true)
    public StorageStatusDto getStorageStatus() {
        return billService.getStorageStatus();
    }

    private int deleteExpensesInRange(LocalDate fromDate, LocalDate toDate) {
        entityManager.createQuery(
                "UPDATE BillRecord b SET b.expenseEntry = NULL "
                        + "WHERE b.expenseEntry IN (SELECT e FROM ExpenseEntry e WHERE e.expenseDate BETWEEN :start AND :end)")
                .setParameter("start", fromDate)
                .setParameter("end", toDate)
                .executeUpdate();
        return entityManager.createQuery(
                "DELETE FROM ExpenseEntry e WHERE e.expenseDate BETWEEN :start AND :end")
                .setParameter("start", fromDate)
                .setParameter("end", toDate)
                .executeUpdate();
    }

    private int deleteNotificationsInRange(DateBounds bounds) {
        return entityManager.createQuery(
                "DELETE FROM Notification n WHERE n.createdAt BETWEEN :start AND :end")
                .setParameter("start", bounds.startInstant())
                .setParameter("end", bounds.endInstant())
                .executeUpdate();
    }

    private int deleteHistoryInRange(LocalDate fromDate, LocalDate toDate) {
        return entityManager.createQuery(
                "DELETE FROM AssignmentHistory h WHERE h.assignmentDate BETWEEN :start AND :end")
                .setParameter("start", fromDate)
                .setParameter("end", toDate)
                .executeUpdate();
    }

    private int deleteStoriesInRange(DateBounds bounds) {
        return entityManager.createQuery(
                "DELETE FROM MemberStory s WHERE s.createdAt BETWEEN :start AND :end")
                .setParameter("start", bounds.startInstant())
                .setParameter("end", bounds.endInstant())
                .executeUpdate();
    }

    private long countReceiptsInRange(LocalDate fromDate, LocalDate toDate) {
        long dedicated = entityManager.createQuery(
                "SELECT COUNT(r) FROM BillReceiptImage r WHERE r.bill.billDate BETWEEN :start AND :end", Long.class)
                .setParameter("start", fromDate)
                .setParameter("end", toDate)
                .getSingleResult();
        long legacy = entityManager.createQuery(
                "SELECT COUNT(b) FROM BillRecord b WHERE b.billDate BETWEEN :start AND :end AND b.receiptImage IS NOT NULL", Long.class)
                .setParameter("start", fromDate)
                .setParameter("end", toDate)
                .getSingleResult();
        return dedicated + legacy;
    }

    private long countBetweenDate(String jpql, DateBounds bounds) {
        Long value = entityManager.createQuery(jpql, Long.class)
                .setParameter("start", bounds.fromDate())
                .setParameter("end", bounds.toDate())
                .getSingleResult();
        return value != null ? value : 0L;
    }

    private long countBetweenInstant(String jpql, DateBounds bounds) {
        Long value = entityManager.createQuery(jpql, Long.class)
                .setParameter("start", bounds.startInstant())
                .setParameter("end", bounds.endInstant())
                .getSingleResult();
        return value != null ? value : 0L;
    }

    private long countWithInstant(String jpql, String paramName, Instant instant) {
        Long value = entityManager.createQuery(jpql, Long.class)
                .setParameter(paramName, instant)
                .getSingleResult();
        return value != null ? value : 0L;
    }

    private long count(String jpql) {
        Long value = entityManager.createQuery(jpql, Long.class).getSingleResult();
        return value != null ? value : 0L;
    }

    private String normalizeTarget(String raw) {
        return raw == null ? "" : raw.trim().toUpperCase(Locale.ROOT);
    }

    private DateBounds validateDateBounds(DatabaseCleanupRequest request) {
        LocalDate fromDate = request.fromDate();
        LocalDate toDate = request.toDate();
        if (fromDate == null || toDate == null) {
            throw new BadRequestException("Both fromDate and toDate are required");
        }
        if (fromDate.isAfter(toDate)) {
            throw new BadRequestException("fromDate cannot be after toDate");
        }
        Instant startInstant = fromDate.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant endInstant = toDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant().minusMillis(1);
        return new DateBounds(fromDate, toDate, startInstant, endInstant);
    }

    private record DateBounds(LocalDate fromDate, LocalDate toDate, Instant startInstant, Instant endInstant) {}
}
