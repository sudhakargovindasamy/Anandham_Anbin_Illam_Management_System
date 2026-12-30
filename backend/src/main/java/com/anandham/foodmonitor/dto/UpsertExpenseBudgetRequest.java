package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record UpsertExpenseBudgetRequest(
        @NotNull(message = "Allocated amount is required")
        @DecimalMin(value = "0.00", message = "Allocated amount cannot be negative")
        BigDecimal allocatedAmount,

        @Size(max = 500, message = "Notes must be at most 500 characters")
        String notes) {}
