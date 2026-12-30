package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.DatabaseCleanupRequest;
import com.anandham.foodmonitor.dto.DatabaseOverviewDto;
import com.anandham.foodmonitor.dto.StorageStatusDto;
import com.anandham.foodmonitor.service.DatabaseService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/database")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Database Management", description = "Admin storage monitoring, table counts, and safe date-range cleanup")
public class DatabaseController {

    private final DatabaseService databaseService;

    public DatabaseController(DatabaseService databaseService) {
        this.databaseService = databaseService;
    }

    @GetMapping("/overview")
    @Operation(summary = "Get database storage usage and table row counts (ADMIN only)")
    public ResponseEntity<DatabaseOverviewDto> getOverview() {
        return ResponseEntity.ok(databaseService.getOverview());
    }

    @PostMapping("/preview")
    @Operation(summary = "Preview exact row count matching cleanup criteria (ADMIN only)")
    public ResponseEntity<Map<String, Object>> preview(@Valid @RequestBody DatabaseCleanupRequest request) {
        return ResponseEntity.ok(databaseService.previewCleanup(request));
    }

    @PostMapping("/cleanup")
    @Operation(summary = "Delete selected records and reclaim PostgreSQL disk space (ADMIN only)")
    public ResponseEntity<Map<String, Object>> cleanup(@Valid @RequestBody DatabaseCleanupRequest request) {
        StorageStatusDto before = databaseService.getStorageStatus();
        int affected = databaseService.cleanup(request);
        boolean vacuumed = affected > 0 && databaseService.reclaimSpaceForTarget(request.target());
        StorageStatusDto after = databaseService.getStorageStatus();
        double reclaimedMb = Math.max(0.0, Math.round((before.usedMb() - after.usedMb()) * 100.0) / 100.0);
        return ResponseEntity.ok(Map.of(
                "affectedCount", affected,
                "target", request.target().toUpperCase(),
                "vacuumed", vacuumed,
                "beforeUsedMb", before.usedMb(),
                "afterUsedMb", after.usedMb(),
                "reclaimedMb", reclaimedMb,
                "storage", after));
    }

    @PostMapping("/reclaim")
    @Operation(summary = "Run VACUUM FULL on cleanable tables to recalculate and reclaim disk space (ADMIN only)")
    public ResponseEntity<Map<String, Object>> reclaim() {
        StorageStatusDto before = databaseService.getStorageStatus();
        boolean vacuumed = databaseService.reclaimSpaceForTarget("ALL_OLD");
        StorageStatusDto after = databaseService.getStorageStatus();
        double reclaimedMb = Math.max(0.0, Math.round((before.usedMb() - after.usedMb()) * 100.0) / 100.0);
        return ResponseEntity.ok(Map.of(
                "vacuumed", vacuumed,
                "beforeUsedMb", before.usedMb(),
                "afterUsedMb", after.usedMb(),
                "reclaimedMb", reclaimedMb,
                "storage", after));
    }
}
