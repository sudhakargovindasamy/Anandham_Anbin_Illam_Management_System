package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.BillStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ReviewBillRequest(
        @NotNull(message = "Review status is required")
        BillStatus status,
        @Size(max = 500, message = "Admin notes must be at most 500 characters")
        String adminNotes) {
}
