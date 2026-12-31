package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.ComplaintStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateComplaintRequest(
        @NotNull(message = "Status is required")
        ComplaintStatus status,
        @Size(max = 1000, message = "Admin note cannot exceed 1000 characters")
        String adminNote) {
}
