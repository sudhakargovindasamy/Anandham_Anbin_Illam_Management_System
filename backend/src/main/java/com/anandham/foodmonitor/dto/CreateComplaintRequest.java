package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.ComplaintCategory;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateComplaintRequest(
        @NotNull(message = "Category is required")
        ComplaintCategory category,
        @NotBlank(message = "Subject is required")
        @Size(min = 3, max = 160, message = "Subject must be between 3 and 160 characters")
        String subject,
        @NotBlank(message = "Complaint message is required")
        @Size(min = 5, max = 2000, message = "Message must be between 5 and 2000 characters")
        String message,
        boolean anonymous) {
}
