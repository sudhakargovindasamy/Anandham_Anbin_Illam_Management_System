package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.WebAuthnCredential;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WebAuthnCredentialRepository extends JpaRepository<WebAuthnCredential, Long> {

    @EntityGraph(attributePaths = {"user", "user.role", "user.member"})
    Optional<WebAuthnCredential> findByCredentialId(String credentialId);

    List<WebAuthnCredential> findByUserIdOrderByCreatedAtDesc(Long userId);

    long countByUserId(Long userId);
}
