package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.BillCategory;
import com.anandham.foodmonitor.entity.BillStatus;
import com.anandham.foodmonitor.entity.ExpensePaymentSource;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record BillRecordDto(
        Long id,
        LocalDate billDate,
        String vendorName,
        BillCategory category,
        String categoryLabel,
        String customCategory,
        BigDecimal totalAmount,
        String itemsSummary,
        String ocrRawText,
        String receiptImage,
        String billNumber,
        BillStatus status,
        ExpensePaymentSource paymentSource,
        boolean reimbursed,
        Instant reimbursedAt,
        Long expenseEntryId,
        String adminNotes,
        String uploadedByUsername,
        String uploadedByName,
        String reviewedByUsername,
        Instant reviewedAt,
        Instant createdAt,
        Instant updatedAt) {
}
