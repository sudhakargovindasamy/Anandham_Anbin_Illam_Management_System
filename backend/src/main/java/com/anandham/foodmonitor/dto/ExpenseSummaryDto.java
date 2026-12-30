package com.anandham.foodmonitor.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record ExpenseSummaryDto(
        String month,
        BigDecimal allocatedAmount,
        String budgetNotes,
        Instant budgetUpdatedAt,
        String budgetUpdatedByUsername,
        BigDecimal totalSpent,
        BigDecimal allocatedSpent,
        BigDecimal memberOwnSpent,
        BigDecimal memberOwnPending,
        BigDecimal remainingAmount,
        BigDecimal overBudgetAmount,
        List<WeeklyExpenseDto> weeklyBreakdown,
        List<MemberContributionDto> memberContributions,
        List<ExpenseEntryDto> entries,
        boolean archived,
        Instant archivedAt,
        int archivedEntryCount) {

    public record WeeklyExpenseDto(
            int weekNumber,
            String label,
            LocalDate startDate,
            LocalDate endDate,
            BigDecimal totalAmount,
            BigDecimal allocatedAmount,
            BigDecimal memberOwnAmount,
            int entryCount) {}

    public record MemberContributionDto(
            Long memberId,
            String memberCode,
            String memberName,
            String memberProfilePhoto,
            BigDecimal totalAmount,
            BigDecimal pendingAmount,
            BigDecimal reimbursedAmount,
            int entryCount) {}
}
