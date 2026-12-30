package com.anandham.foodmonitor.dto;

import java.util.List;

public record DatabaseOverviewDto(
        StorageStatusDto storage,
        List<TableStatDto> tables) {

    public record TableStatDto(
            String key,
            String label,
            long rowCount,
            String description,
            boolean cleanable) {}
}
