package com.anandham.foodmonitor.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.anandham.foodmonitor.dto.PushSubscriptionRequest;
import com.anandham.foodmonitor.entity.PushSubscription;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.repository.PushSubscriptionRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

class WebPushServiceTest {

    private PushSubscriptionRepository repository;
    private WebPushService service;
    private User victim;
    private User attacker;

    @BeforeEach
    void setUp() {
        repository = mock(PushSubscriptionRepository.class);
        service = new WebPushService(repository, false, "", "", "");

        victim = new User();
        ReflectionTestUtils.setField(victim, "id", 10L);
        attacker = new User();
        ReflectionTestUtils.setField(attacker, "id", 20L);
    }

    @Test
    void subscribeCreatesNewSubscriptionForCurrentUser() {
        when(repository.findByEndpoint("https://push.example/ep1")).thenReturn(Optional.empty());

        service.subscribe(victim, new PushSubscriptionRequest(
                "https://push.example/ep1", "key1", "auth1", "Android"));

        ArgumentCaptor<PushSubscription> captor = ArgumentCaptor.forClass(PushSubscription.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue().getUser().getId()).isEqualTo(10L);
        assertThat(captor.getValue().getP256dh()).isEqualTo("key1");
    }

    @Test
    void subscribeAllowsOwnerToRefreshKeys() {
        PushSubscription existing = new PushSubscription();
        existing.setUser(victim);
        existing.setEndpoint("https://push.example/ep1");
        existing.setP256dh("oldKey");
        existing.setAuth("oldAuth");
        when(repository.findByEndpoint("https://push.example/ep1")).thenReturn(Optional.of(existing));

        service.subscribe(victim, new PushSubscriptionRequest(
                "https://push.example/ep1", "newKey", "newAuth", "Android"));

        verify(repository).save(existing);
        assertThat(existing.getUser().getId()).isEqualTo(10L);
        assertThat(existing.getP256dh()).isEqualTo("newKey");
        assertThat(existing.getAuth()).isEqualTo("newAuth");
    }

    @Test
    void subscribeBlocksDifferentUserFromHijackingExistingEndpoint() {
        PushSubscription existing = new PushSubscription();
        existing.setUser(victim);
        existing.setEndpoint("https://push.example/ep1");
        existing.setP256dh("victimKey");
        existing.setAuth("victimAuth");
        when(repository.findByEndpoint("https://push.example/ep1")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.subscribe(attacker, new PushSubscriptionRequest(
                "https://push.example/ep1", "attackerKey", "attackerAuth", "EvilBrowser")))
                .isInstanceOf(AccessDeniedException.class);

        verify(repository, never()).save(any());
        assertThat(existing.getUser().getId()).isEqualTo(10L);
        assertThat(existing.getP256dh()).isEqualTo("victimKey");
        assertThat(existing.getAuth()).isEqualTo("victimAuth");
    }
}
