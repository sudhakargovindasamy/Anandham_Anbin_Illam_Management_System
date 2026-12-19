package com.anandham.foodmonitor.dto;

import java.time.Instant;

public record MemberStoryDto(
        Long id,
        Long userId,
        String authorName,
        String authorRole,
        String authorPhoto,
        String mediaData,
        String caption,
        Instant createdAt,
        Instant expiresAt) {
}
