package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.LoginResponse;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.security.CurrentUserService;
import com.anandham.foodmonitor.security.WebAuthnService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth/passkey")
@Tag(name = "Biometric Unlock (WebAuthn)", description = "Hardware Face ID / Face Unlock / Fingerprint passkeys")
public class WebAuthnController {

    private final WebAuthnService webAuthnService;
    private final CurrentUserService currentUserService;

    public WebAuthnController(WebAuthnService webAuthnService, CurrentUserService currentUserService) {
        this.webAuthnService = webAuthnService;
        this.currentUserService = currentUserService;
    }

    @GetMapping("/status")
    @Operation(summary = "List biometric devices registered for the current user")
    public ResponseEntity<List<Map<String, Object>>> status() {
        User user = currentUserService.requireCurrentUser();
        return ResponseEntity.ok(webAuthnService.listForUser(user));
    }

    @PostMapping("/register/options")
    @Operation(summary = "Create WebAuthn registration options for Face / Fingerprint unlock")
    public ResponseEntity<Map<String, Object>> registerOptions(HttpServletRequest request) {
        User user = currentUserService.requireCurrentUser();
        return ResponseEntity.ok(webAuthnService.createRegistrationOptions(user, request.getHeader("Origin")));
    }

    @PostMapping("/register/verify")
    @Operation(summary = "Verify and store a new Face / Fingerprint public key for the current user")
    public ResponseEntity<Map<String, Object>> registerVerify(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        User user = currentUserService.requireCurrentUser();
        return ResponseEntity.ok(webAuthnService.verifyRegistration(
                user,
                body.get("clientDataJSON"),
                body.get("attestationObject"),
                body.get("deviceLabel"),
                request.getHeader("Origin")));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Remove a registered biometric device")
    public ResponseEntity<Void> remove(@PathVariable Long id) {
        User user = currentUserService.requireCurrentUser();
        webAuthnService.deleteForUser(user, id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/login/options")
    @Operation(summary = "Create WebAuthn login challenge (public)")
    public ResponseEntity<Map<String, Object>> loginOptions(
            @RequestBody(required = false) Map<String, String> body,
            HttpServletRequest request) {
        String username = body != null ? body.get("username") : null;
        return ResponseEntity.ok(webAuthnService.createLoginOptions(username, request.getHeader("Origin")));
    }

    @PostMapping("/login/verify")
    @Operation(summary = "Verify Face / Fingerprint signature and issue JWT (public)")
    public ResponseEntity<LoginResponse> loginVerify(
            @RequestBody Map<String, String> body,
            HttpServletRequest request) {
        return ResponseEntity.ok(webAuthnService.verifyLogin(
                body.get("id"),
                body.get("clientDataJSON"),
                body.get("authenticatorData"),
                body.get("signature"),
                request.getHeader("Origin")));
    }
}
