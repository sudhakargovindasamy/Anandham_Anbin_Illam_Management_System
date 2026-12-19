package com.anandham.foodmonitor.dto;

public record StorageStatusDto(
        long usedBytes,
        double usedMb,
        long alertThresholdMb,
        long limitMb,
        boolean alertTriggered) {
}
