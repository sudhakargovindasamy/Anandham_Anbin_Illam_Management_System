package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.CreateSignupRequest;
import com.anandham.foodmonitor.dto.SignupRequestDto;
import com.anandham.foodmonitor.entity.MemberStatus;
import com.anandham.foodmonitor.entity.SignupRequest;
import com.anandham.foodmonitor.entity.SignupRequestStatus;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.BusinessConflictException;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.MemberRepository;
import com.anandham.foodmonitor.repository.SignupRequestRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SignupRequestService {

    private final SignupRequestRepository signupRequestRepository;
    private final MemberRepository memberRepository;
    private final CurrentUserService currentUserService;

    public SignupRequestService(
            SignupRequestRepository signupRequestRepository,
            MemberRepository memberRepository,
            CurrentUserService currentUserService) {
        this.signupRequestRepository = signupRequestRepository;
        this.memberRepository = memberRepository;
        this.currentUserService = currentUserService;
    }

    @Transactional
    public SignupRequestDto submitRequest(CreateSignupRequest request) {
        String memberCode = MemberCodeNormalizer.normalizeDisplay(request.memberCode());
        String targetKey = MemberCodeNormalizer.canonicalKey(memberCode);
        String fullName = request.fullName().trim();
        String phone = request.phoneNumber().trim().replaceAll("[\\s-]+", "");

        if (targetKey.isEmpty()) {
            throw new BusinessConflictException("Member ID must contain letters or digits.");
        }
        for (var existing : memberRepository.findAll()) {
            if (MemberCodeNormalizer.canonicalKey(existing.getMemberCode()).equals(targetKey)) {
                throw new BusinessConflictException(
                        "Member ID '" + memberCode + "' matches already registered Member ID '"
                                + existing.getMemberCode()
                                + "'. Please sign in or contact admin.");
            }
        }
        if (memberRepository.existsByPhoneNumberAndStatus(phone, MemberStatus.ACTIVE)) {
            throw new BusinessConflictException(
                    "Phone number '" + phone + "' is already registered. Please sign in or contact admin.");
        }
        for (SignupRequest pending : signupRequestRepository.findByStatusOrderByCreatedAtDesc(SignupRequestStatus.PENDING)) {
            if (MemberCodeNormalizer.canonicalKey(pending.getMemberCode()).equals(targetKey)) {
                throw new BusinessConflictException(
                        "A sign-up request for Member ID '" + pending.getMemberCode()
                                + "' (same as '" + memberCode + "') has already been sent to the admin.");
            }
        }
        if (signupRequestRepository.existsByPhoneNumberAndStatus(phone, SignupRequestStatus.PENDING)) {
            throw new BusinessConflictException(
                    "A sign-up request for phone number '" + phone + "' is already pending admin review.");
        }

        SignupRequest entity = new SignupRequest();
        entity.setFullName(fullName);
        entity.setPhoneNumber(phone);
        entity.setMemberCode(memberCode);
        entity.setStatus(SignupRequestStatus.PENDING);

        return toDto(signupRequestRepository.save(entity));
    }

    @Transactional(readOnly = true)
    public List<SignupRequestDto> listRequests(SignupRequestStatus status) {
        List<SignupRequest> items = status != null
                ? signupRequestRepository.findByStatusOrderByCreatedAtDesc(status)
                : signupRequestRepository.findAllByOrderByCreatedAtDesc();
        return items.stream().map(this::toDto).toList();
    }

    @Transactional
    public SignupRequestDto updateStatus(Long id, SignupRequestStatus nextStatus) {
        User admin = currentUserService.requireCurrentUser();
        SignupRequest entity = signupRequestRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Sign-up request not found: " + id));
        entity.setStatus(nextStatus);
        entity.setReviewedByUser(admin);
        entity.setReviewedAt(Instant.now());
        return toDto(signupRequestRepository.save(entity));
    }

    private SignupRequestDto toDto(SignupRequest entity) {
        return new SignupRequestDto(
                entity.getId(),
                entity.getFullName(),
                entity.getPhoneNumber(),
                entity.getMemberCode(),
                entity.getStatus(),
                entity.getReviewedAt(),
                entity.getCreatedAt());
    }
}
