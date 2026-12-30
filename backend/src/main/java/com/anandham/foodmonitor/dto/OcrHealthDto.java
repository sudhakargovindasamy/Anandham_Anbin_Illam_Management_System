package com.anandham.foodmonitor.dto;

import java.util.List;

public record OcrHealthDto(
        String status,
        String service,
        String primaryEngine,
        boolean handwritingSupported,
        List<EngineStatus> engines,
        boolean configured) {

    public record EngineStatus(
            String name,
            boolean available,
            String role,
            String notes) {
    }
}
