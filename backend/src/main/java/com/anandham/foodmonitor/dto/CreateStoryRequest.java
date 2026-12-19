package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateStoryRequest(
        @NotBlank(message = "Story image is required")
        @Size(max = 500000, message = "Story image is too large after compression")
        String mediaData,
        @Size(max = 240, message = "Caption must be at most 240 characters")
        String caption) {
}
