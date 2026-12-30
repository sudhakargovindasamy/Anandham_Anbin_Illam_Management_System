package com.anandham.foodmonitor.security;

import com.anandham.foodmonitor.entity.User;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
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
    private final boolean resetAtMidnight;
    private final ZoneId resetZone;

    public JwtTokenService(
            JwtEncoder jwtEncoder,
            @Value("${app.jwt.expiration-minutes:720}") long expirationMinutes,
            @Value("${app.jwt.reset-at-midnight:true}") boolean resetAtMidnight,
            @Value("${app.jwt.reset-zone:Asia/Kolkata}") String resetZone) {
        this.jwtEncoder = jwtEncoder;
        this.expirationMinutes = expirationMinutes;
        this.resetAtMidnight = resetAtMidnight;
        this.resetZone = ZoneId.of(resetZone == null || resetZone.isBlank() ? "Asia/Kolkata" : resetZone.trim());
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
        if (!resetAtMidnight) {
            return now.plus(expirationMinutes, ChronoUnit.MINUTES);
        }
        Instant nextMidnight = now.atZone(resetZone)
                .toLocalDate()
                .plusDays(1)
                .atStartOfDay(resetZone)
                .toInstant();
        if (!nextMidnight.isAfter(now)) {
            nextMidnight = nextMidnight.plus(1, ChronoUnit.DAYS);
        }
        return nextMidnight;
    }

    public long getExpirationSeconds() {
        Instant now = Instant.now();
        return Math.max(1L, Duration.between(now, resolveExpiresAt(now)).getSeconds());
    }
}
