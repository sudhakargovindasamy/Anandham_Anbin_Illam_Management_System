package com.anandham.foodmonitor.dto;

import com.anandham.foodmonitor.entity.SignupRequestStatus;
import java.time.Instant;

public record SignupRequestDto(
        Long id,
        String fullName,
        String phoneNumber,
        String memberCode,
        SignupRequestStatus status,
        Instant reviewedAt,
        Instant createdAt) {
}
