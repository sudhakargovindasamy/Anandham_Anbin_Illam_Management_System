package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record ExpenseEntryRequest(
        @NotNull(message = "Expense date is required")
        LocalDate expenseDate,

        @NotBlank(message = "Description is required")
        @Size(max = 180, message = "Description must be at most 180 characters")
        String title,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "0.01", message = "Amount must be greater than 0")
        BigDecimal amount,

        @NotNull(message = "Payment source is required")
        ExpensePaymentSource paymentSource,

        Long paidByMemberId,

        Boolean reimbursed,

        @Size(max = 500, message = "Notes must be at most 500 characters")
        String notes) {}
