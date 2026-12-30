package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PushSubscriptionRequest(
        @NotBlank(message = "Push subscription endpoint is required")
        @Size(max = 2000, message = "Push endpoint is too long")
        String endpoint,
        @NotBlank(message = "Push p256dh key is required")
        @Size(max = 500, message = "p256dh key is too long")
        String p256dh,
        @NotBlank(message = "Push auth key is required")
        @Size(max = 500, message = "auth key is too long")
        String auth,
        @Size(max = 300)
        String userAgent) {
}
