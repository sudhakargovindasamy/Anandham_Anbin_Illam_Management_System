package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.SignupRequestDto;
import com.anandham.foodmonitor.entity.SignupRequestStatus;
import com.anandham.foodmonitor.service.SignupRequestService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/signup-requests")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Sign-Up Requests", description = "Admin review of member registration requests submitted from the login page")
public class SignupRequestController {

    private final SignupRequestService signupRequestService;

    public SignupRequestController(SignupRequestService signupRequestService) {
        this.signupRequestService = signupRequestService;
    }

    @GetMapping
    @Operation(summary = "List sign-up requests optionally filtered by status (Admin only)")
    public ResponseEntity<List<SignupRequestDto>> listRequests(
            @RequestParam(required = false) SignupRequestStatus status) {
        return ResponseEntity.ok(signupRequestService.listRequests(status));
    }

    @PatchMapping("/{id}/reviewed")
    @Operation(summary = "Mark a sign-up request as reviewed (Admin only)")
    public ResponseEntity<SignupRequestDto> markReviewed(@PathVariable Long id) {
        return ResponseEntity.ok(signupRequestService.updateStatus(id, SignupRequestStatus.REVIEWED));
    }

    @PatchMapping("/{id}/dismiss")
    @Operation(summary = "Dismiss a sign-up request (Admin only)")
    public ResponseEntity<SignupRequestDto> dismiss(@PathVariable Long id) {
        return ResponseEntity.ok(signupRequestService.updateStatus(id, SignupRequestStatus.DISMISSED));
    }
}
