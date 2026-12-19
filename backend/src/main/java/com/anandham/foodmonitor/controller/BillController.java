package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.BillAnalyticsDto;
import com.anandham.foodmonitor.dto.BillRecordDto;
import com.anandham.foodmonitor.dto.CreateBillRequest;
import com.anandham.foodmonitor.dto.ReviewBillRequest;
import com.anandham.foodmonitor.dto.StorageStatusDto;
import com.anandham.foodmonitor.entity.BillCategory;
import com.anandham.foodmonitor.entity.BillShop;
import com.anandham.foodmonitor.entity.BillStatus;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.repository.BillShopRepository;
import com.anandham.foodmonitor.service.BillService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bills")
@Tag(name = "Billing & Expense Analytics", description = "Receipt uploads, OCR bill records, admin verification, and expense analytics")
public class BillController {

    private final BillService billService;
    private final BillShopRepository billShopRepository;

    public BillController(BillService billService, BillShopRepository billShopRepository) {
        this.billService = billService;
        this.billShopRepository = billShopRepository;
    }

    @PostMapping
    @Operation(summary = "Upload a new bill/receipt record (MEMBER or ADMIN)")
    public ResponseEntity<BillRecordDto> createBill(@Valid @RequestBody CreateBillRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(billService.createBill(request));
    }

    @GetMapping("/my")
    @Operation(summary = "Get bills uploaded by the currently authenticated user")
    public ResponseEntity<List<BillRecordDto>> getMyBills() {
        return ResponseEntity.ok(billService.getMyBills());
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "List and filter all bills (ADMIN only)")
    public ResponseEntity<List<BillRecordDto>> listBills(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) BillCategory category,
            @RequestParam(required = false) BillStatus status) {
        return ResponseEntity.ok(billService.listBills(month, category, status));
    }

    @PatchMapping("/{id}/review")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Verify or reject an uploaded bill (ADMIN only)")
    public ResponseEntity<BillRecordDto> reviewBill(
            @PathVariable Long id,
            @Valid @RequestBody ReviewBillRequest request) {
        return ResponseEntity.ok(billService.reviewBill(id, request));
    }

    @GetMapping("/analytics")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Get monthly, daily, and category expense analytics (ADMIN only)")
    public ResponseEntity<BillAnalyticsDto> getAnalytics(
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(billService.getAnalytics(month));
    }

    @GetMapping("/storage-status")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Get database storage usage and 450 MB alert status (ADMIN only)")
    public ResponseEntity<StorageStatusDto> getStorageStatus() {
        return ResponseEntity.ok(billService.getStorageStatus());
    }

    @PostMapping("/cleanup-receipts")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Clear stored receipt images for a month with admin permission (ADMIN only)")
    public ResponseEntity<Map<String, Integer>> cleanupReceipts(
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(Map.of("clearedCount", billService.cleanupReceiptImagesForMonth(month)));
    }

    @PostMapping("/cleanup")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Delete receipt photos or bill records in a date range with explicit admin approval (ADMIN only)")
    public ResponseEntity<Map<String, Object>> cleanupByDateRange(
            @RequestParam LocalDate fromDate,
            @RequestParam LocalDate toDate,
            @RequestParam(defaultValue = "RECEIPTS") String mode) {
        int affected = billService.cleanupByDateRange(fromDate, toDate, mode);
        return ResponseEntity.ok(Map.of("affectedCount", affected, "mode", mode.toUpperCase()));
    }

    @GetMapping("/shops")
    @Operation(summary = "List admin-registered billing shops")
    public ResponseEntity<List<BillShop>> listShops() {
        return ResponseEntity.ok(billShopRepository.findAllByOrderByNameAsc());
    }

    @PostMapping("/shops")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Register a new shop name for billing dropdown (ADMIN only)")
    public ResponseEntity<BillShop> addShop(@RequestBody Map<String, String> body) {
        String name = body != null ? String.valueOf(body.getOrDefault("name", "")).trim() : "";
        if (name.isEmpty() || name.length() > 160) {
            throw new BadRequestException("Shop name must be between 1 and 160 characters");
        }
        if (billShopRepository.existsByNameIgnoreCase(name)) {
            throw new BadRequestException("Shop '" + name + "' is already registered");
        }
        BillShop shop = new BillShop();
        shop.setName(name);
        return ResponseEntity.status(HttpStatus.CREATED).body(billShopRepository.save(shop));
    }

    @DeleteMapping("/shops/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Delete a registered billing shop (ADMIN only)")
    public ResponseEntity<Void> deleteShop(@PathVariable Long id) {
        if (billShopRepository.existsById(id)) {
            billShopRepository.deleteById(id);
        }
        return ResponseEntity.noContent().build();
    }
}
