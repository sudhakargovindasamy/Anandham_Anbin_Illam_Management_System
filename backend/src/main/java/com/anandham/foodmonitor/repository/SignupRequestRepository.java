package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.SignupRequest;
import com.anandham.foodmonitor.entity.SignupRequestStatus;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SignupRequestRepository extends JpaRepository<SignupRequest, Long> {

    List<SignupRequest> findByStatusOrderByCreatedAtDesc(SignupRequestStatus status);

    List<SignupRequest> findAllByOrderByCreatedAtDesc();

    boolean existsByMemberCodeIgnoreCaseAndStatus(String memberCode, SignupRequestStatus status);

    boolean existsByPhoneNumberAndStatus(String phoneNumber, SignupRequestStatus status);
}
