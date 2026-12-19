package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateStoryRequest(
        @NotBlank(message = "Story media is required")
        @Size(max = 2200000, message = "Story media is too large (keep images compressed or videos under ~1.5 MB)")
        String mediaData,
        @Size(max = 240, message = "Caption must be at most 240 characters")
        String caption) {
}
