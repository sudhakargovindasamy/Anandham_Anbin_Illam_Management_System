package com.anandham.foodmonitor.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import org.junit.jupiter.api.Test;

class JwtTokenServiceTest {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Test
    void shouldExpireAllTokensAtDailyTwoAmIst() {
        Instant morning = ZonedDateTime.of(2026, 12, 31, 10, 45, 0, 0, IST).toInstant();
        Instant nextResetFromMorning = JwtTokenService.nextDailyReset(morning, IST, 2, 0);
        assertThat(nextResetFromMorning)
                .isEqualTo(ZonedDateTime.of(2027, 1, 1, 2, 0, 0, 0, IST).toInstant());

        Instant lateNight = ZonedDateTime.of(2026, 12, 31, 23, 30, 0, 0, IST).toInstant();
        Instant nextResetFromLateNight = JwtTokenService.nextDailyReset(lateNight, IST, 2, 0);
        assertThat(nextResetFromLateNight)
                .isEqualTo(ZonedDateTime.of(2027, 1, 1, 2, 0, 0, 0, IST).toInstant());

        Instant beforeTwoAm = ZonedDateTime.of(2026, 12, 31, 1, 59, 59, 0, IST).toInstant();
        Instant nextResetBeforeTwoAm = JwtTokenService.nextDailyReset(beforeTwoAm, IST, 2, 0);
        assertThat(nextResetBeforeTwoAm)
                .isEqualTo(ZonedDateTime.of(2026, 12, 31, 2, 0, 0, 0, IST).toInstant());

        Instant exactTwoAm = ZonedDateTime.of(2026, 12, 31, 2, 0, 0, 0, IST).toInstant();
        Instant nextResetExactTwoAm = JwtTokenService.nextDailyReset(exactTwoAm, IST, 2, 0);
        assertThat(nextResetExactTwoAm)
                .isEqualTo(ZonedDateTime.of(2027, 1, 1, 2, 0, 0, 0, IST).toInstant());
    }

    @Test
    void shouldComputeLastDailyTwoAmResetCutoffCorrectly() {
        Instant beforeTwoAm = ZonedDateTime.of(2026, 12, 31, 1, 30, 0, 0, IST).toInstant();
        assertThat(JwtTokenService.lastDailyReset(beforeTwoAm, IST, 2, 0))
                .isEqualTo(ZonedDateTime.of(2026, 12, 30, 2, 0, 0, 0, IST).toInstant());

        Instant exactTwoAm = ZonedDateTime.of(2026, 12, 31, 2, 0, 0, 0, IST).toInstant();
        assertThat(JwtTokenService.lastDailyReset(exactTwoAm, IST, 2, 0))
                .isEqualTo(ZonedDateTime.of(2026, 12, 31, 2, 0, 0, 0, IST).toInstant());

        Instant afterTwoAm = ZonedDateTime.of(2026, 12, 31, 10, 45, 0, 0, IST).toInstant();
        assertThat(JwtTokenService.lastDailyReset(afterTwoAm, IST, 2, 0))
                .isEqualTo(ZonedDateTime.of(2026, 12, 31, 2, 0, 0, 0, IST).toInstant());
    }

    @Test
    void shouldExpireTokensAfterFiveHoursWhenDailyResetDisabled() {
        JwtTokenService service = new JwtTokenService(null, 300, false, "Asia/Kolkata", 2, 0);
        Instant now = ZonedDateTime.of(2026, 12, 31, 10, 0, 0, 0, IST).toInstant();
        assertThat(service.resolveExpiresAt(now)).isEqualTo(now.plusSeconds(5L * 3600L));
    }
}
