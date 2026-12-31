package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.ComplaintCategory;
import com.anandham.foodmonitor.entity.ComplaintStatus;
import java.time.Instant;

public record ComplaintDto(
        Long id,
        ComplaintCategory category,
        String subject,
        String message,
        boolean anonymous,
        String submittedByName,
        String submittedByMemberCode,
        String submittedByUsername,
        ComplaintStatus status,
        String adminNote,
        Instant resolvedAt,
        Instant createdAt,
        Instant updatedAt) {
}
