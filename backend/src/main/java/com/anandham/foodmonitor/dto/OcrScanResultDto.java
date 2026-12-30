package com.anandham.foodmonitor.dto;

import java.util.List;

public record OcrScanResultDto(
        boolean success,
        Boolean isBill,
        String notBillReason,
        String engineUsed,
        String modeRequested,
        String receiptType,
        long processingMs,
        int rotationAppliedDeg,
        int imageWidth,
        int imageHeight,
        double overallConfidence,
        ExtractedField vendorName,
        ExtractedField billDate,
        ExtractedField totalAmount,
        ExtractedField category,
        ExtractedField billNo,
        ExtractedField billTime,
        Double grossAmount,
        Double coinage,
        List<ExtractedLineItem> items,
        String itemsSummary,
        String rawText,
        List<String> uncertainFields,
        List<String> warnings,
        boolean handwritingDetected) {

    public record ExtractedField(
            String value,
            double confidence,
            boolean uncertain,
            String reason) {
    }

    public record ExtractedLineItem(
            String name,
            Double mrp,
            Double qty,
            Double rate,
            Double amount,
            double confidence,
            boolean uncertain) {
    }
}
