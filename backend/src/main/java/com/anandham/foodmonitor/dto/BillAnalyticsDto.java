package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.BillCategory;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record BillAnalyticsDto(
        String month,
        BigDecimal verifiedTotal,
        BigDecimal monthTotal,
        BigDecimal todayTotal,
        long verifiedCount,
        long pendingCount,
        long rejectedCount,
        List<CategoryBreakdown> categories,
        List<DailyTotal> dailyTotals) {

    public record CategoryBreakdown(
            BillCategory category,
            String label,
            BigDecimal totalAmount,
            long count,
            double percentage) {
    }

    public record DailyTotal(
            LocalDate date,
            BigDecimal totalAmount,
            long count) {
    }
}
