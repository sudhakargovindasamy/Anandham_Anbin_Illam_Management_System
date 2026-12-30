package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.Size;

public record PostponeAssignmentRequest(
        @Size(max = 250, message = "Reason must be 250 characters or fewer")
        String reason) {
}
