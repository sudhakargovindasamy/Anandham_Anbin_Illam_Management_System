package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.BillCategory;
import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateBillRequest(
        @NotNull(message = "Bill date is required")
        LocalDate billDate,
        @NotBlank(message = "Vendor or shop name is required")
        @Size(max = 160, message = "Vendor name must be at most 160 characters")
        String vendorName,
        @NotNull(message = "Bill category is required")
        BillCategory category,
        @Size(max = 120, message = "Custom category must be at most 120 characters")
        String customCategory,
        @NotNull(message = "Total amount is required")
        @DecimalMin(value = "0.01", message = "Total amount must be greater than zero")
        @Digits(integer = 10, fraction = 2, message = "Total amount must have at most 2 decimal places")
        BigDecimal totalAmount,
        @Size(max = 4000, message = "Items summary must be at most 4000 characters")
        String itemsSummary,
        @Size(max = 20000, message = "OCR raw text must be at most 20000 characters")
        String ocrRawText,
        @Size(max = 600000, message = "Receipt image is too large (max ~400 KB after compression)")
        String receiptImage,
        @Size(max = 80, message = "Bill number must be at most 80 characters")
        String billNumber,
        ExpensePaymentSource paymentSource) {
}
