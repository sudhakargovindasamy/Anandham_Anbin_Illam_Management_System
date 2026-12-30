package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.NotBlank;
import java.time.LocalDate;

public record DatabaseCleanupRequest(
        @NotBlank(message = "Cleanup target is required")
        String target,
        LocalDate fromDate,
        LocalDate toDate) {}
