package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.ChangePasswordRequest;
import com.anandham.foodmonitor.dto.CreateSignupRequest;
import com.anandham.foodmonitor.dto.LoginRequest;
import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.dto.SignupRequestDto;
import com.anandham.foodmonitor.dto.UpdateProfilePhotoRequest;
import com.anandham.foodmonitor.dto.UserProfileDto;
import com.anandham.foodmonitor.service.AuthService;
import com.anandham.foodmonitor.service.SignupRequestService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Authentication", description = "Login, current user profile, and password management")
public class AuthController {

    private final AuthService authService;
    private final SignupRequestService signupRequestService;

    public AuthController(AuthService authService, SignupRequestService signupRequestService) {
        this.authService = authService;
        this.signupRequestService = signupRequestService;
    }

    @PostMapping("/login")
    @Operation(summary = "Authenticate user and issue JWT bearer token")
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/signup-request")
    @Operation(summary = "Submit a member sign-up request for admin approval")
    public ResponseEntity<SignupRequestDto> submitSignupRequest(
            @Valid @RequestBody CreateSignupRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(signupRequestService.submitRequest(request));
    }

    @GetMapping("/me")
    @Operation(summary = "Get current authenticated user profile")
    public ResponseEntity<UserProfileDto> me() {
        return ResponseEntity.ok(authService.getCurrentUserProfile());
    }

    @PostMapping("/change-password")
    @Operation(summary = "Change password for the currently authenticated user")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(request);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/me/photo")
    @Operation(summary = "Update profile photo for the currently authenticated user")
    public ResponseEntity<UserProfileDto> updateProfilePhoto(
            @Valid @RequestBody UpdateProfilePhotoRequest request) {
        return ResponseEntity.ok(authService.updateProfilePhoto(request));
    }

    @DeleteMapping("/me/photo")
    @Operation(summary = "Remove profile photo for the currently authenticated user")
    public ResponseEntity<UserProfileDto> removeProfilePhoto() {
        return ResponseEntity.ok(authService.removeProfilePhoto());
    }
}
