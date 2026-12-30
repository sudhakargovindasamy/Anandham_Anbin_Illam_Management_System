package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.PushSubscriptionRequest;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.security.CurrentUserService;
import com.anandham.foodmonitor.service.WebPushService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/push")
@Tag(name = "Web Push Notifications", description = "VAPID Web Push device subscriptions and test alerts")
public class PushController {

    private final WebPushService webPushService;
    private final CurrentUserService currentUserService;

    public PushController(WebPushService webPushService, CurrentUserService currentUserService) {
        this.webPushService = webPushService;
        this.currentUserService = currentUserService;
    }

    @GetMapping("/public-key")
    @Operation(summary = "Get the server VAPID public key for browser push subscription")
    public ResponseEntity<Map<String, Object>> getPublicKey() {
        return ResponseEntity.ok(Map.of(
                "configured", webPushService.isConfigured(),
                "publicKey", webPushService.getPublicKey()));
    }

    @GetMapping("/status")
    @Operation(summary = "Get push configuration status and subscribed device count for current user")
    public ResponseEntity<Map<String, Object>> getStatus() {
        User current = currentUserService.requireCurrentUser();
        return ResponseEntity.ok(Map.of(
                "configured", webPushService.isConfigured(),
                "deviceCount", webPushService.countSubscriptionsForUser(current.getId())));
    }

    @PostMapping("/subscribe")
    @Operation(summary = "Register or refresh a Web Push subscription for the current user")
    public ResponseEntity<Map<String, Object>> subscribe(@Valid @RequestBody PushSubscriptionRequest request) {
        User current = currentUserService.requireCurrentUser();
        webPushService.subscribe(current, request);
        return ResponseEntity.ok(Map.of(
                "subscribed", true,
                "deviceCount", webPushService.countSubscriptionsForUser(current.getId())));
    }

    @DeleteMapping("/unsubscribe")
    @Operation(summary = "Remove a Web Push subscription for the current user")
    public ResponseEntity<Map<String, Object>> unsubscribe(@RequestParam String endpoint) {
        User current = currentUserService.requireCurrentUser();
        boolean removed = webPushService.unsubscribe(current, endpoint);
        return ResponseEntity.ok(Map.of(
                "removed", removed,
                "deviceCount", webPushService.countSubscriptionsForUser(current.getId())));
    }

    @PostMapping("/test")
    @Operation(summary = "Send a test push notification to the current user's subscribed devices")
    public ResponseEntity<Map<String, Object>> sendTest() {
        User current = currentUserService.requireCurrentUser();
        return ResponseEntity.ok(webPushService.sendTestToUser(current));
    }
}
