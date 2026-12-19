package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.MemberStory;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MemberStoryRepository extends JpaRepository<MemberStory, Long> {

    List<MemberStory> findByExpiresAtAfterOrderByCreatedAtDesc(Instant now);

    @Modifying
    @Query("DELETE FROM MemberStory s WHERE s.expiresAt <= :now")
    int deleteExpired(@Param("now") Instant now);
}
