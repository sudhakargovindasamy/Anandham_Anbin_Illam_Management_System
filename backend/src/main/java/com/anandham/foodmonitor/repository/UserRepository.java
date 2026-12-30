package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.RoleName;
import com.anandham.foodmonitor.entity.User;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, Long> {
    interface MemberPhotoRow {
        Long getMemberId();
        String getProfilePhoto();
    }

    @EntityGraph(attributePaths = {"role", "member"})
    Optional<User> findByUsernameIgnoreCase(String username);
    @EntityGraph(attributePaths = {"role", "member"})
    Optional<User> findByMemberMemberCodeIgnoreCase(String memberCode);
    boolean existsByUsernameIgnoreCase(String username);
    Optional<User> findByMemberId(Long memberId);
    List<User> findByMemberIdIn(Collection<Long> memberIds);
    long countByRoleName(RoleName name);

    List<User> findByFinanceManagerTrue();

    @Query("""
            SELECT u.member.id AS memberId, u.profilePhoto AS profilePhoto
            FROM User u
            WHERE u.member.id IN :memberIds
              AND u.profilePhoto IS NOT NULL
              AND u.profilePhoto <> ''
            """)
    List<MemberPhotoRow> findProfilePhotosByMemberIds(@Param("memberIds") Collection<Long> memberIds);
}
