package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record ExpenseEntryDto(
        Long id,
        String expenseMonth,
        LocalDate expenseDate,
        String title,
        BigDecimal amount,
        ExpensePaymentSource paymentSource,
        Long paidByMemberId,
        String paidByMemberCode,
        String paidByMemberName,
        String paidByMemberProfilePhoto,
        boolean reimbursed,
        Instant reimbursedAt,
        String notes,
        String createdByUsername,
        String updatedByUsername,
        Instant createdAt,
        Instant updatedAt) {}
