package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.PushSubscription;
import com.anandham.foodmonitor.entity.RoleName;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Long> {

    Optional<PushSubscription> findByEndpoint(String endpoint);

    List<PushSubscription> findByUserId(Long userId);

    List<PushSubscription> findByUserMemberId(Long memberId);

    List<PushSubscription> findByUserRoleName(RoleName roleName);

    long countByUserId(Long userId);
}
