package com.anandham.foodmonitor.security;

import com.anandham.foodmonitor.entity.User;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

@Service
public class JwtTokenService {

    private final JwtEncoder jwtEncoder;
    private final long expirationMinutes;
    private final boolean dailyResetEnabled;
    private final ZoneId resetZone;
    private final int resetHour;
    private final int resetMinute;

    public JwtTokenService(
            JwtEncoder jwtEncoder,
            @Value("${app.jwt.expiration-minutes:300}") long expirationMinutes,
            @Value("${app.jwt.reset-at-midnight:false}") boolean dailyResetEnabled,
            @Value("${app.jwt.reset-zone:Asia/Kolkata}") String resetZone,
            @Value("${app.jwt.reset-hour:2}") int resetHour,
            @Value("${app.jwt.reset-minute:0}") int resetMinute) {
        this.jwtEncoder = jwtEncoder;
        this.expirationMinutes = expirationMinutes;
        this.dailyResetEnabled = dailyResetEnabled;
        this.resetZone = parseZone(resetZone);
        this.resetHour = Math.max(0, Math.min(23, resetHour));
        this.resetMinute = Math.max(0, Math.min(59, resetMinute));
    }

    public String generateToken(User user) {
        Instant now = Instant.now();
        Instant expiresAt = resolveExpiresAt(now);

        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
                .issuer("anandham-food-monitor")
                .issuedAt(now)
                .expiresAt(expiresAt)
                .subject(user.getUsername())
                .claim("userId", user.getId())
                .claim("role", user.getRole().getName().name());

        if (user.getMember() != null) {
            claims.claim("memberId", user.getMember().getId());
        }

        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(header, claims.build())).getTokenValue();
    }

    public Instant resolveExpiresAt(Instant now) {
        if (!dailyResetEnabled) {
            return now.plus(expirationMinutes, ChronoUnit.MINUTES);
        }
        return nextDailyReset(now, resetZone, resetHour, resetMinute);
    }

    public Instant resolveLastReset(Instant now) {
        return lastDailyReset(now, resetZone, resetHour, resetMinute);
    }

    public long getExpirationSeconds() {
        Instant now = Instant.now();
        return Math.max(1L, Duration.between(now, resolveExpiresAt(now)).getSeconds());
    }

    public static ZoneId parseZone(String resetZone) {
        return ZoneId.of(resetZone == null || resetZone.isBlank() ? "Asia/Kolkata" : resetZone.trim());
    }

    public static Instant nextDailyReset(Instant now, ZoneId zone, int hour, int minute) {
        ZonedDateTime zonedNow = now.atZone(zone);
        LocalDate today = zonedNow.toLocalDate();
        ZonedDateTime todayReset = today.atTime(hour, minute).atZone(zone);
        ZonedDateTime nextReset = zonedNow.isBefore(todayReset) ? todayReset : todayReset.plusDays(1);
        return nextReset.toInstant();
    }

    public static Instant lastDailyReset(Instant now, ZoneId zone, int hour, int minute) {
        ZonedDateTime zonedNow = now.atZone(zone);
        LocalDate today = zonedNow.toLocalDate();
        ZonedDateTime todayReset = today.atTime(hour, minute).atZone(zone);
        ZonedDateTime lastReset = zonedNow.isBefore(todayReset) ? todayReset.minusDays(1) : todayReset;
        return lastReset.toInstant();
    }
}
