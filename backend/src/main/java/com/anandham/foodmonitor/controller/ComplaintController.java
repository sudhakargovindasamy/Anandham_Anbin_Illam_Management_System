package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.ComplaintDto;
import com.anandham.foodmonitor.dto.CreateComplaintRequest;
import com.anandham.foodmonitor.dto.UpdateComplaintRequest;
import com.anandham.foodmonitor.entity.ComplaintStatus;
import com.anandham.foodmonitor.service.ComplaintService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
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
@RequestMapping("/api/complaints")
@Tag(name = "Private Complaint Box", description = "Confidential complaints readable exclusively by ADMIN")
public class ComplaintController {

    private final ComplaintService complaintService;

    public ComplaintController(ComplaintService complaintService) {
        this.complaintService = complaintService;
    }

    @PostMapping
    @Operation(summary = "Submit a private complaint directly to ADMIN (any authenticated user)")
    public ResponseEntity<Map<String, Object>> submitComplaint(
            @Valid @RequestBody CreateComplaintRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(complaintService.submitComplaint(request));
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "List all submitted complaints (ADMIN strictly only — never Finance Manager or Members)")
    public ResponseEntity<List<ComplaintDto>> listComplaints(
            @RequestParam(required = false) ComplaintStatus status) {
        return ResponseEntity.ok(complaintService.listAllForAdmin(status));
    }

    @GetMapping("/open-count")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Get count of OPEN complaints (ADMIN only)")
    public ResponseEntity<Map<String, Long>> openCount() {
        return ResponseEntity.ok(Map.of("openCount", complaintService.countOpen()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Update complaint status and private admin note (ADMIN only)")
    public ResponseEntity<ComplaintDto> updateComplaint(
            @PathVariable Long id,
            @Valid @RequestBody UpdateComplaintRequest request) {
        return ResponseEntity.ok(complaintService.updateByAdmin(id, request));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Delete a complaint record (ADMIN only)")
    public ResponseEntity<Void> deleteComplaint(@PathVariable Long id) {
        complaintService.deleteByAdmin(id);
        return ResponseEntity.noContent().build();
    }
}
