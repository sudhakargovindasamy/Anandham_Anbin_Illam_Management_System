package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.ExpenseEntryDto;
import com.anandham.foodmonitor.dto.ExpenseEntryRequest;
import com.anandham.foodmonitor.dto.ExpenseSummaryDto;
import com.anandham.foodmonitor.dto.ExpenseSummaryDto.MemberContributionDto;
import com.anandham.foodmonitor.dto.ExpenseSummaryDto.WeeklyExpenseDto;
import com.anandham.foodmonitor.dto.MemberSummaryDto;
import com.anandham.foodmonitor.dto.UpsertExpenseBudgetRequest;
import com.anandham.foodmonitor.entity.ExpenseBudget;
import com.anandham.foodmonitor.entity.ExpenseEntry;
import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import com.anandham.foodmonitor.entity.Member;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.MonthlyExpenseSummary;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.BusinessConflictException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.BillRecordRepository;
import com.anandham.foodmonitor.repository.ExpenseBudgetRepository;
import com.anandham.foodmonitor.repository.ExpenseEntryRepository;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.repository.MonthlyExpenseSummaryRepository;
import com.anandham.foodmonitor.repository.UserRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class ExpenseService {

    private static final Logger log = LoggerFactory.getLogger(ExpenseService.class);
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

    private final ExpenseBudgetRepository budgetRepository;
    private final ExpenseEntryRepository entryRepository;
    private final MonthlyExpenseSummaryRepository summaryArchiveRepository;
    private final MemberRepository memberRepository;
    private final UserRepository userRepository;
    private final BillRecordRepository billRecordRepository;
    private final CurrentUserService currentUserService;
    private final DtoMapper dtoMapper;
    private final ObjectMapper objectMapper;

    public ExpenseService(
            ExpenseBudgetRepository budgetRepository,
            ExpenseEntryRepository entryRepository,
            MonthlyExpenseSummaryRepository summaryArchiveRepository,
            MemberRepository memberRepository,
            UserRepository userRepository,
            BillRecordRepository billRecordRepository,
            CurrentUserService currentUserService,
            DtoMapper dtoMapper,
            ObjectMapper objectMapper) {
        this.budgetRepository = budgetRepository;
        this.entryRepository = entryRepository;
        this.summaryArchiveRepository = summaryArchiveRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.billRecordRepository = billRecordRepository;
        this.currentUserService = currentUserService;
        this.dtoMapper = dtoMapper;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public List<MemberSummaryDto> listActiveMemberSummaries() {
        List<Member> members = memberRepository.findByStatusOrderByRegistrationDateAscIdAsc(MemberStatus.ACTIVE);
        Map<Long, String> photos = dtoMapper.loadProfilePhotos(
                members.stream().map(Member::getId).toList());
        return members.stream()
                .sorted(Comparator.comparing(
                        (Member m) -> m.getFullName() == null ? "" : m.getFullName().trim(),
                        String.CASE_INSENSITIVE_ORDER))
                .map(m -> dtoMapper.toMemberSummary(m, photos))
                .toList();
    }

    @Transactional(readOnly = true)
    public ExpenseSummaryDto getSummary(String monthParam) {
        YearMonth yearMonth = parseMonthOrCurrent(monthParam);
        String monthKey = yearMonth.toString();

        ExpenseBudget budget = budgetRepository.findByBudgetMonth(monthKey).orElse(null);
        BigDecimal allocatedBudget = budget != null ? scale(budget.getAllocatedAmount()) : ZERO;

        List<ExpenseEntry> rawEntries = entryRepository.findByExpenseMonthOrderByExpenseDateDescIdDesc(monthKey);
        if (rawEntries.isEmpty()) {
            MonthlyExpenseSummary archived = summaryArchiveRepository.findById(monthKey).orElse(null);
            if (archived != null && archived.getEntryCount() > 0) {
                return fromArchivedSummary(archived, budget);
            }
        }
        Map<Long, String> profilePhotos = loadProfilePhotos(rawEntries.stream()
                .map(ExpenseEntry::getPaidByMember)
                .filter(Objects::nonNull)
                .map(Member::getId)
                .collect(Collectors.toSet()));
        List<ExpenseEntryDto> entryDtos = rawEntries.stream()
                .map(e -> toEntryDto(e, profilePhotos))
                .toList();

        BigDecimal allocatedSpent = ZERO;
        BigDecimal memberOwnSpent = ZERO;
        BigDecimal memberOwnPending = ZERO;

        Map<Long, ContributionAccumulator> contributions = new LinkedHashMap<>();
        int lastDay = yearMonth.lengthOfMonth();
        int weekCount = lastDay > 28 ? 5 : 4;
        WeekAccumulator[] weeks = new WeekAccumulator[weekCount];
        for (int i = 0; i < weekCount; i++) {
            int startDay = i * 7 + 1;
            int endDay = (i == 4) ? lastDay : Math.min(startDay + 6, lastDay);
            weeks[i] = new WeekAccumulator(
                    i + 1,
                    "Week " + (i + 1) + " (" + startDay + "–" + endDay + ")",
                    yearMonth.atDay(startDay),
                    yearMonth.atDay(endDay));
        }

        for (ExpenseEntry entry : rawEntries) {
            BigDecimal amount = scale(entry.getAmount());
            int weekIndex = Math.min((entry.getExpenseDate().getDayOfMonth() - 1) / 7, weekCount - 1);
            WeekAccumulator week = weeks[weekIndex];
            week.total = week.total.add(amount);
            week.count++;

            if (entry.getPaymentSource() == ExpensePaymentSource.MEMBER_OWN) {
                memberOwnSpent = memberOwnSpent.add(amount);
                week.memberOwn = week.memberOwn.add(amount);
                if (!entry.isReimbursed()) {
                    memberOwnPending = memberOwnPending.add(amount);
                }

                Member paidBy = entry.getPaidByMember();
                if (paidBy != null) {
                    ContributionAccumulator acc = contributions.computeIfAbsent(
                            paidBy.getId(),
                            id -> new ContributionAccumulator(paidBy.getId(), paidBy.getMemberCode(), paidBy.getFullName()));
                    acc.total = acc.total.add(amount);
                    if (entry.isReimbursed()) {
                        acc.reimbursed = acc.reimbursed.add(amount);
                    } else {
                        acc.pending = acc.pending.add(amount);
                    }
                    acc.count++;
                }
            } else {
                allocatedSpent = allocatedSpent.add(amount);
                week.allocated = week.allocated.add(amount);
            }
        }

        BigDecimal totalSpent = allocatedSpent.add(memberOwnSpent);
        BigDecimal remainingAmount = allocatedBudget.subtract(totalSpent);
        BigDecimal overBudgetAmount = remainingAmount.signum() < 0 ? remainingAmount.negate() : ZERO;

        List<WeeklyExpenseDto> weeklyBreakdown = new ArrayList<>(weekCount);
        for (WeekAccumulator w : weeks) {
            weeklyBreakdown.add(new WeeklyExpenseDto(
                    w.weekNumber,
                    w.label,
                    w.startDate,
                    w.endDate,
                    scale(w.total),
                    scale(w.allocated),
                    scale(w.memberOwn),
                    w.count));
        }

        List<MemberContributionDto> memberContributions = contributions.values().stream()
                .map(c -> new MemberContributionDto(
                        c.memberId,
                        c.memberCode,
                        c.memberName,
                        profilePhotos.get(c.memberId),
                        scale(c.total),
                        scale(c.pending),
                        scale(c.reimbursed),
                        c.count))
                .sorted(Comparator.comparing(MemberContributionDto::totalAmount).reversed()
                        .thenComparing(MemberContributionDto::memberName, String.CASE_INSENSITIVE_ORDER))
                .toList();

        return new ExpenseSummaryDto(
                monthKey,
                allocatedBudget,
                budget != null ? budget.getNotes() : null,
                budget != null ? budget.getUpdatedAt() : null,
                budget != null && budget.getUpdatedByUser() != null ? budget.getUpdatedByUser().getUsername() : null,
                scale(totalSpent),
                scale(allocatedSpent),
                scale(memberOwnSpent),
                scale(memberOwnPending),
                scale(remainingAmount),
                scale(overBudgetAmount),
                weeklyBreakdown,
                memberContributions,
                entryDtos,
                false,
                null,
                entryDtos.size());
    }

    @Transactional
    public void archiveMonthSummary(String monthParam, String reason) {
        YearMonth yearMonth = parseMonthStrict(monthParam);
        String monthKey = yearMonth.toString();
        List<ExpenseEntry> rawEntries = entryRepository.findByExpenseMonthOrderByExpenseDateDescIdDesc(monthKey);
        MonthlyExpenseSummary existing = summaryArchiveRepository.findById(monthKey).orElse(null);

        // Never overwrite a non-empty historical archive with zeros after entries have been purged.
        if (rawEntries.isEmpty() && existing != null && existing.getEntryCount() > 0) {
            return;
        }
        if (rawEntries.isEmpty() && budgetRepository.findByBudgetMonth(monthKey).isEmpty()) {
            return;
        }

        ExpenseSummaryDto live = getSummary(monthKey);
        if (live.archived()) {
            return;
        }

        BigDecimal memberOwnReimbursed = live.memberContributions().stream()
                .map(MemberContributionDto::reimbursedAmount)
                .reduce(ZERO, BigDecimal::add);

        MonthlyExpenseSummary archive = existing != null ? existing : new MonthlyExpenseSummary();
        archive.setExpenseMonth(monthKey);
        archive.setAllocatedAmount(scale(live.allocatedAmount()));
        archive.setBudgetNotes(live.budgetNotes());
        archive.setTotalSpent(scale(live.totalSpent()));
        archive.setAllocatedSpent(scale(live.allocatedSpent()));
        archive.setMemberOwnSpent(scale(live.memberOwnSpent()));
        archive.setMemberOwnPending(scale(live.memberOwnPending()));
        archive.setMemberOwnReimbursed(scale(memberOwnReimbursed));
        archive.setRemainingAmount(scale(live.remainingAmount()));
        archive.setOverBudgetAmount(scale(live.overBudgetAmount()));
        archive.setEntryCount(live.entries().size());
        archive.setWeeklyBreakdownJson(writeJsonSafe(live.weeklyBreakdown()));
        archive.setMemberContributionsJson(writeJsonSafe(stripPhotosForArchive(live.memberContributions())));
        archive.setArchivedReason(reason != null && !reason.isBlank() ? reason : "AUTO_SYNC");
        archive.setArchivedAt(Instant.now());
        summaryArchiveRepository.save(archive);
    }

    private ExpenseSummaryDto fromArchivedSummary(MonthlyExpenseSummary archived, ExpenseBudget liveBudget) {
        List<WeeklyExpenseDto> weeks = readListSafe(archived.getWeeklyBreakdownJson(), WeeklyExpenseDto[].class);
        List<MemberContributionDto> rawContribs = readListSafe(
                archived.getMemberContributionsJson(), MemberContributionDto[].class);

        Set<Long> memberIds = rawContribs.stream()
                .map(MemberContributionDto::memberId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, String> photos = loadProfilePhotos(memberIds);
        List<MemberContributionDto> hydratedContribs = rawContribs.stream()
                .map(c -> new MemberContributionDto(
                        c.memberId(),
                        c.memberCode(),
                        c.memberName(),
                        c.memberId() != null ? photos.get(c.memberId()) : null,
                        scale(c.totalAmount()),
                        scale(c.pendingAmount()),
                        scale(c.reimbursedAmount()),
                        c.entryCount()))
                .toList();

        BigDecimal allocated = liveBudget != null
                ? scale(liveBudget.getAllocatedAmount())
                : scale(archived.getAllocatedAmount());
        BigDecimal totalSpent = scale(archived.getTotalSpent());
        BigDecimal remaining = allocated.subtract(totalSpent);
        BigDecimal overBudget = remaining.signum() < 0 ? remaining.negate() : ZERO;

        return new ExpenseSummaryDto(
                archived.getExpenseMonth(),
                allocated,
                liveBudget != null ? liveBudget.getNotes() : archived.getBudgetNotes(),
                liveBudget != null ? liveBudget.getUpdatedAt() : archived.getArchivedAt(),
                liveBudget != null && liveBudget.getUpdatedByUser() != null
                        ? liveBudget.getUpdatedByUser().getUsername()
                        : null,
                totalSpent,
                scale(archived.getAllocatedSpent()),
                scale(archived.getMemberOwnSpent()),
                scale(archived.getMemberOwnPending()),
                scale(remaining),
                scale(overBudget),
                weeks,
                hydratedContribs,
                List.of(),
                true,
                archived.getArchivedAt(),
                archived.getEntryCount());
    }

    private List<MemberContributionDto> stripPhotosForArchive(List<MemberContributionDto> items) {
        return items.stream()
                .map(c -> new MemberContributionDto(
                        c.memberId(),
                        c.memberCode(),
                        c.memberName(),
                        null,
                        c.totalAmount(),
                        c.pendingAmount(),
                        c.reimbursedAmount(),
                        c.entryCount()))
                .toList();
    }

    private String writeJsonSafe(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            log.warn("Failed to serialize monthly expense summary archive JSON: {}", ex.getMessage());
            return "[]";
        }
    }

    private <T> List<T> readListSafe(String json, Class<T[]> arrayType) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            T[] parsed = objectMapper.readValue(json, arrayType);
            return parsed != null ? Arrays.asList(parsed) : List.of();
        } catch (Exception ex) {
            log.warn("Failed to deserialize monthly expense summary archive JSON: {}", ex.getMessage());
            return List.of();
        }
    }

    @Transactional
    public ExpenseSummaryDto upsertBudget(String monthParam, UpsertExpenseBudgetRequest request) {
        YearMonth yearMonth = parseMonthStrict(monthParam);
        String monthKey = yearMonth.toString();
        User actor = currentUserService.requireCurrentUser();

        ExpenseBudget budget = budgetRepository.findByBudgetMonth(monthKey).orElseGet(ExpenseBudget::new);
        budget.setBudgetMonth(monthKey);
        budget.setAllocatedAmount(scale(request.allocatedAmount()));
        budget.setNotes(trimOrNull(request.notes()));
        budget.setUpdatedByUser(actor);
        budgetRepository.save(budget);
        archiveMonthSummary(monthKey, "AUTO_SYNC");

        return getSummary(monthKey);
    }

    @Transactional
    public ExpenseEntryDto createEntry(ExpenseEntryRequest request) {
        User actor = currentUserService.requireCurrentUser();
        ExpenseEntry entry = new ExpenseEntry();
        entry.setCreatedByUser(actor);
        applyEntryFields(entry, request, actor);
        ExpenseEntry saved = entryRepository.save(entry);
        archiveMonthSummary(saved.getExpenseMonth(), "AUTO_SYNC");
        return toEntryDto(saved);
    }

    @Transactional
    public ExpenseEntryDto updateEntry(Long id, ExpenseEntryRequest request) {
        User actor = currentUserService.requireCurrentUser();
        ExpenseEntry entry = entryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Expense entry not found"));
        String oldMonth = entry.getExpenseMonth();
        applyEntryFields(entry, request, actor);
        ExpenseEntry saved = entryRepository.save(entry);
        archiveMonthSummary(saved.getExpenseMonth(), "AUTO_SYNC");
        if (!oldMonth.equals(saved.getExpenseMonth())) {
            archiveMonthSummary(oldMonth, "AUTO_SYNC");
        }
        return toEntryDto(saved);
    }

    @Transactional
    public ExpenseEntryDto updateReimbursed(Long id, boolean reimbursed) {
        User actor = currentUserService.requireCurrentUser();
        ExpenseEntry entry = entryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Expense entry not found"));
        if (entry.getPaymentSource() != ExpensePaymentSource.MEMBER_OWN) {
            throw new BadRequestException("Only member own-money entries can be marked reimbursed");
        }
        if (entry.isReimbursed() && !reimbursed) {
            throw new BusinessConflictException(
                    "This expense entry is already marked as Paid and cannot be reversed to Pending.");
        }
        if (entry.isReimbursed() && reimbursed) {
            return toEntryDto(entry);
        }
        entry.setReimbursed(reimbursed);
        entry.setReimbursedAt(reimbursed ? Instant.now() : null);
        entry.setUpdatedByUser(actor);
        ExpenseEntry saved = entryRepository.save(entry);
        archiveMonthSummary(saved.getExpenseMonth(), "AUTO_SYNC");
        return toEntryDto(saved);
    }

    @Transactional
    public void deleteEntry(Long id) {
        ExpenseEntry existing = entryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Expense entry not found"));
        String monthKey = existing.getExpenseMonth();
        billRecordRepository.clearExpenseEntryReference(id);
        entryRepository.deleteById(id);
        archiveMonthSummary(monthKey, "AUTO_SYNC");
    }

    private void applyEntryFields(ExpenseEntry entry, ExpenseEntryRequest request, User actor) {
        boolean alreadyPaid = entry.getId() != null && entry.isReimbursed();
        if (alreadyPaid) {
            if (request.paymentSource() != ExpensePaymentSource.MEMBER_OWN) {
                throw new BusinessConflictException(
                        "Cannot change payment source after this entry has been marked as Paid.");
            }
            if (!Boolean.TRUE.equals(request.reimbursed())) {
                throw new BusinessConflictException(
                        "This expense entry is already marked as Paid and cannot be reversed to Pending.");
            }
        }

        LocalDate date = request.expenseDate();
        entry.setExpenseDate(date);
        entry.setExpenseMonth(YearMonth.from(date).toString());
        entry.setTitle(request.title().trim());
        entry.setAmount(scale(request.amount()));
        entry.setPaymentSource(request.paymentSource());
        entry.setNotes(trimOrNull(request.notes()));
        entry.setUpdatedByUser(actor);

        if (request.paymentSource() == ExpensePaymentSource.MEMBER_OWN) {
            if (request.paidByMemberId() == null) {
                throw new BadRequestException("Please select the member who paid their own money");
            }
            Member member = memberRepository.findById(request.paidByMemberId())
                    .orElseThrow(() -> new ResourceNotFoundException("Selected member not found"));
            entry.setPaidByMember(member);
            boolean reimbursed = Boolean.TRUE.equals(request.reimbursed());
            if (reimbursed && !entry.isReimbursed()) {
                entry.setReimbursedAt(Instant.now());
            } else if (!reimbursed) {
                entry.setReimbursedAt(null);
            }
            entry.setReimbursed(reimbursed);
        } else {
            entry.setPaidByMember(null);
            entry.setReimbursed(false);
            entry.setReimbursedAt(null);
        }
    }

    private Map<Long, String> loadProfilePhotos(Set<Long> memberIds) {
        if (memberIds == null || memberIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> photos = new HashMap<>();
        for (UserRepository.MemberPhotoRow row : userRepository.findProfilePhotosByMemberIds(memberIds)) {
            if (row.getProfilePhoto() != null && !row.getProfilePhoto().isBlank()) {
                photos.put(row.getMemberId(), row.getProfilePhoto());
            }
        }
        return photos;
    }

    private ExpenseEntryDto toEntryDto(ExpenseEntry e) {
        Member paidBy = e.getPaidByMember();
        Map<Long, String> photos = paidBy != null ? loadProfilePhotos(Set.of(paidBy.getId())) : Map.of();
        return toEntryDto(e, photos);
    }

    private ExpenseEntryDto toEntryDto(ExpenseEntry e, Map<Long, String> profilePhotos) {
        Member paidBy = e.getPaidByMember();
        return new ExpenseEntryDto(
                e.getId(),
                e.getExpenseMonth(),
                e.getExpenseDate(),
                e.getTitle(),
                scale(e.getAmount()),
                e.getPaymentSource(),
                paidBy != null ? paidBy.getId() : null,
                paidBy != null ? paidBy.getMemberCode() : null,
                paidBy != null ? paidBy.getFullName() : null,
                paidBy != null ? profilePhotos.get(paidBy.getId()) : null,
                e.isReimbursed(),
                e.getReimbursedAt(),
                e.getNotes(),
                e.getCreatedByUser() != null ? e.getCreatedByUser().getUsername() : null,
                e.getUpdatedByUser() != null ? e.getUpdatedByUser().getUsername() : null,
                e.getCreatedAt(),
                e.getUpdatedAt());
    }

    private YearMonth parseMonthOrCurrent(String monthParam) {
        if (monthParam == null || monthParam.isBlank()) {
            return YearMonth.now();
        }
        return parseMonthStrict(monthParam);
    }

    private YearMonth parseMonthStrict(String monthParam) {
        if (monthParam == null || monthParam.isBlank()) {
            throw new BadRequestException("Month is required in YYYY-MM format");
        }
        try {
            return YearMonth.parse(monthParam.trim());
        } catch (DateTimeParseException ex) {
            throw new BadRequestException("Invalid month format. Use YYYY-MM (e.g., 2026-12)");
        }
    }

    private BigDecimal scale(BigDecimal value) {
        return (value == null ? BigDecimal.ZERO : value).setScale(2, RoundingMode.HALF_UP);
    }

    private String trimOrNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static final class WeekAccumulator {
        final int weekNumber;
        final String label;
        final LocalDate startDate;
        final LocalDate endDate;
        BigDecimal total = ZERO;
        BigDecimal allocated = ZERO;
        BigDecimal memberOwn = ZERO;
        int count;

        WeekAccumulator(int weekNumber, String label, LocalDate startDate, LocalDate endDate) {
            this.weekNumber = weekNumber;
            this.label = label;
            this.startDate = startDate;
            this.endDate = endDate;
        }
    }

    private static final class ContributionAccumulator {
        final Long memberId;
        final String memberCode;
        final String memberName;
        BigDecimal total = ZERO;
        BigDecimal pending = ZERO;
        BigDecimal reimbursed = ZERO;
        int count;

        ContributionAccumulator(Long memberId, String memberCode, String memberName) {
            this.memberId = memberId;
            this.memberCode = memberCode;
            this.memberName = memberName;
        }
    }
}
