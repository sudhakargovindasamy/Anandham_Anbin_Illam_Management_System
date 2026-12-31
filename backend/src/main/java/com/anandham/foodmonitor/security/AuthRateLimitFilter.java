package com.anandham.foodmonitor.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Lightweight in-memory sliding-window rate limiter protecting public auth endpoints
 * against credential stuffing and signup-request spam while allowing shared hostel WiFi NAT.
 */
@Component
public class AuthRateLimitFilter extends OncePerRequestFilter {

    private static final int LOGIN_MAX_REQUESTS = 60;
    private static final long LOGIN_WINDOW_MS = 15L * 60L * 1000L;

    private static final int SIGNUP_MAX_REQUESTS = 15;
    private static final long SIGNUP_WINDOW_MS = 60L * 60L * 1000L;

    private static final int MAX_TRACKED_KEYS = 4096;

    private final boolean enabled;
    private final ConcurrentHashMap<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

    public AuthRateLimitFilter(@Value("${app.security.rate-limit.enabled:true}") boolean enabled) {
        this.enabled = enabled;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        if (!enabled || !HttpMethod.POST.matches(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = request.getRequestURI();
        int limit;
        long windowMs;
        if ("/api/auth/login".equals(path) || "/api/auth/passkey/login/verify".equals(path)) {
            limit = LOGIN_MAX_REQUESTS;
            windowMs = LOGIN_WINDOW_MS;
        } else if ("/api/auth/signup-request".equals(path)) {
            limit = SIGNUP_MAX_REQUESTS;
            windowMs = SIGNUP_WINDOW_MS;
        } else {
            filterChain.doFilter(request, response);
            return;
        }

        String key = path + "|" + extractClientIp(request);
        long now = System.currentTimeMillis();
        if (buckets.size() > MAX_TRACKED_KEYS) {
            buckets.entrySet().removeIf(entry -> {
                Deque<Long> q = entry.getValue();
                synchronized (q) {
                    pruneExpired(q, now - LOGIN_WINDOW_MS);
                    return q.isEmpty();
                }
            });
        }

        Deque<Long> timestamps = buckets.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        boolean allowed;
        long retryAfterSeconds = 60;
        synchronized (timestamps) {
            long cutoff = now - windowMs;
            pruneExpired(timestamps, cutoff);
            if (timestamps.size() >= limit) {
                allowed = false;
                Long oldest = timestamps.peekFirst();
                if (oldest != null) {
                    retryAfterSeconds = Math.max(1L, ((oldest + windowMs) - now + 999L) / 1000L);
                }
            } else {
                timestamps.addLast(now);
                allowed = true;
            }
        }

        if (!allowed) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
            String body = """
                    {"timestamp":"%s","status":429,"error":"Too Many Requests","message":"Too many attempts. Please wait before trying again.","path":"%s"}"""
                    .formatted(Instant.now(), path);
            response.getWriter().write(body);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private static void pruneExpired(Deque<Long> queue, long cutoff) {
        while (!queue.isEmpty() && queue.peekFirst() < cutoff) {
            queue.pollFirst();
        }
    }

    private static String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
