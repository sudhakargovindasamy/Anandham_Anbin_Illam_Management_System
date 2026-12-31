package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.PushSubscriptionRequest;
import com.anandham.foodmonitor.entity.PushSubscription;
import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.PushSubscriptionRepository;
import java.nio.charset.StandardCharsets;
import java.security.Security;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WebPushService {

    private static final Logger log = LoggerFactory.getLogger(WebPushService.class);

    private final PushSubscriptionRepository subscriptionRepository;
    private final boolean configured;
    private final String publicKey;
    private final PushService pushService;

    public WebPushService(
            PushSubscriptionRepository subscriptionRepository,
            @Value("${app.push.enabled:true}") boolean enabled,
            @Value("${app.push.vapid-public-key:}") String publicKey,
            @Value("${app.push.vapid-private-key:}") String privateKey,
            @Value("${app.push.vapid-subject:mailto:admin@anbin-illam.local}") String subject) {
        this.subscriptionRepository = subscriptionRepository;
        this.publicKey = publicKey == null ? "" : publicKey.trim();
        String trimmedPrivate = privateKey == null ? "" : privateKey.trim();
        String trimmedSubject = (subject == null || subject.isBlank())
                ? "mailto:admin@anbin-illam.local"
                : subject.trim();

        PushService initialized = null;
        boolean ready = false;
        if (enabled && !this.publicKey.isEmpty() && !trimmedPrivate.isEmpty()) {
            try {
                if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
                    Security.addProvider(new BouncyCastleProvider());
                }
                initialized = new PushService(this.publicKey, trimmedPrivate, trimmedSubject);
                ready = true;
                log.info("Web Push (VAPID) enabled.");
            } catch (Exception ex) {
                log.warn("Failed to initialize Web Push VAPID service: {}", ex.getMessage());
            }
        } else {
            log.info("Web Push (VAPID) disabled or missing VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.");
        }
        this.pushService = initialized;
        this.configured = ready;
    }

    public boolean isConfigured() {
        return configured;
    }

    public String getPublicKey() {
        return configured ? publicKey : "";
    }

    @Transactional(readOnly = true)
    public long countSubscriptionsForUser(Long userId) {
        if (userId == null) {
            return 0L;
        }
        return subscriptionRepository.countByUserId(userId);
    }

    @Transactional
    public void subscribe(User user, PushSubscriptionRequest request) {
        String normalizedEndpoint = request.endpoint().trim();
        Optional<PushSubscription> existingOpt = subscriptionRepository.findByEndpoint(normalizedEndpoint);
        PushSubscription sub;
        if (existingOpt.isPresent()) {
            sub = existingOpt.get();
            if (!sub.getUser().getId().equals(user.getId())) {
                throw new AccessDeniedException(
                        "Push subscription endpoint is already registered to another user.");
            }
        } else {
            sub = new PushSubscription();
            sub.setUser(user);
            sub.setEndpoint(normalizedEndpoint);
        }
        sub.setP256dh(request.p256dh().trim());
        sub.setAuth(request.auth().trim());
        String ua = request.userAgent();
        sub.setUserAgent(ua != null && ua.length() > 300 ? ua.substring(0, 300) : ua);
        subscriptionRepository.save(sub);
    }

    @Transactional
    public boolean unsubscribe(User user, String endpoint) {
        if (endpoint == null || endpoint.isBlank()) {
            return false;
        }
        return subscriptionRepository.findByEndpoint(endpoint.trim())
                .filter(existing -> existing.getUser().getId().equals(user.getId()))
                .map(existing -> {
                    subscriptionRepository.delete(existing);
                    return true;
                })
                .orElse(false);
    }

    @Transactional
    public void sendToMember(Long memberId, String title, String body, String url, String tag) {
        if (!configured || memberId == null) {
            return;
        }
        List<PushSubscription> subs = subscriptionRepository.findByUserMemberId(memberId);
        if (subs.isEmpty()) {
            return;
        }
        sendBatch(subs, title, body, url, tag);
    }

    @Transactional
    public void sendToAdmins(String title, String body, String url, String tag) {
        if (!configured) {
            return;
        }
        List<PushSubscription> subs = subscriptionRepository.findByUserRoleName(RoleName.ADMIN);
        if (subs.isEmpty()) {
            return;
        }
        sendBatch(subs, title, body, url, tag);
    }

    @Transactional
    public Map<String, Object> sendTestToUser(User user) {
        if (!configured) {
            return Map.of(
                    "configured", false,
                    "sentCount", 0,
                    "failedCount", 0,
                    "message", "Web Push VAPID keys are not configured on the server.");
        }
        List<PushSubscription> subs = subscriptionRepository.findByUserId(user.getId());
        if (subs.isEmpty()) {
            return Map.of(
                    "configured", true,
                    "sentCount", 0,
                    "failedCount", 0,
                    "message", "No phone/browser subscribed yet. Tap Enable Phone Alerts first.");
        }
        int[] counts = sendBatch(
                subs,
                "Anbin Illam Alert Test",
                "Push notifications are working on this device!",
                "/notifications",
                "anbin-illam-test");
        return Map.of(
                "configured", true,
                "sentCount", counts[0],
                "failedCount", counts[1],
                "message", counts[0] > 0
                        ? "Test push sent to " + counts[0] + " device(s)."
                        : "Push delivery failed. Try re-enabling alerts on this device.");
    }

    private int[] sendBatch(List<PushSubscription> subs, String title, String body, String url, String tag) {
        int sent = 0;
        int failed = 0;
        byte[] payload = buildJsonPayload(title, body, url, tag).getBytes(StandardCharsets.UTF_8);

        for (PushSubscription sub : subs) {
            try {
                Notification notification = new Notification(
                        sub.getEndpoint(),
                        sub.getP256dh(),
                        sub.getAuth(),
                        payload);
                HttpResponse response = pushService.send(notification);
                int status = response.getStatusLine().getStatusCode();
                if (status >= 200 && status < 300) {
                    sent++;
                } else if (status == 404 || status == 410) {
                    // Subscription expired or revoked by browser — clean up automatically.
                    subscriptionRepository.delete(sub);
                    log.info("Removed expired push subscription id={} (HTTP {})", sub.getId(), status);
                } else {
                    failed++;
                    log.warn("Web Push HTTP {} for subscription id={}", status, sub.getId());
                }
            } catch (Exception ex) {
                failed++;
                log.warn("Web Push send failed for subscription id={}: {}", sub.getId(), ex.getMessage());
            }
        }
        return new int[] {sent, failed};
    }

    private String buildJsonPayload(String title, String body, String url, String tag) {
        return "{\"title\":\"" + escapeJson(title)
                + "\",\"body\":\"" + escapeJson(body)
                + "\",\"url\":\"" + escapeJson(url != null ? url : "/notifications")
                + "\",\"tag\":\"" + escapeJson(tag != null ? tag : "anbin-illam-alert")
                + "\"}";
    }

    private String escapeJson(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(value.length() + 16);
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            switch (ch) {
                case '\\' -> sb.append("\\\\");
                case '"' -> sb.append("\\\"");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (ch < 0x20) {
                        sb.append(String.format("\\u%04x", (int) ch));
                    } else {
                        sb.append(ch);
                    }
                }
            }
        }
        return sb.toString();
    }
}
