package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.ComplaintDto;
import com.anandham.foodmonitor.dto.CreateComplaintRequest;
import com.anandham.foodmonitor.dto.UpdateComplaintRequest;
import com.anandham.foodmonitor.entity.Complaint;
import com.anandham.foodmonitor.entity.ComplaintStatus;
import com.anandham.foodmonitor.entity.User;
import com.anandham.foodmonitor.exception.ResourceNotFoundException;
import com.anandham.foodmonitor.repository.ComplaintRepository;
import com.anandham.foodmonitor.security.CurrentUserService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ComplaintService {

    private final ComplaintRepository complaintRepository;
    private final CurrentUserService currentUserService;
    private final WebPushService webPushService;

    public ComplaintService(
            ComplaintRepository complaintRepository,
            CurrentUserService currentUserService,
            WebPushService webPushService) {
        this.complaintRepository = complaintRepository;
        this.currentUserService = currentUserService;
        this.webPushService = webPushService;
    }

    @Transactional
    public Map<String, Object> submitComplaint(CreateComplaintRequest request) {
        Complaint complaint = new Complaint();
        complaint.setCategory(request.category());
        complaint.setSubject(request.subject().trim());
        complaint.setMessage(request.message().trim());
        complaint.setAnonymous(request.anonymous());
        complaint.setStatus(ComplaintStatus.OPEN);

        if (request.anonymous()) {
            // Truly anonymous: do not persist sender user reference at all.
            complaint.setSubmittedBy(null);
        } else {
            User currentUser = currentUserService.requireCurrentUser();
            complaint.setSubmittedBy(currentUser);
        }

        Complaint saved = complaintRepository.save(complaint);

        // Send private push alert to ADMIN devices without leaking complaint text on lock screen.
        webPushService.sendToAdmins(
                "New Private Complaint",
                "Open Complaint Box in Anbin Illam to review privately.",
                "/complaints",
                "anbin-complaint-" + saved.getId());

        return Map.of(
                "id", saved.getId(),
                "status", saved.getStatus().name(),
                "anonymous", saved.isAnonymous(),
                "createdAt", saved.getCreatedAt().toString(),
                "message", "Your confidential complaint has been sent privately to the Admin.");
    }

    @Transactional(readOnly = true)
    public List<ComplaintDto> listAllForAdmin(ComplaintStatus status) {
        List<Complaint> rows = status != null
                ? complaintRepository.findByStatusOrderByCreatedAtDesc(status)
                : complaintRepository.findAllByOrderByCreatedAtDesc();
        return rows.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public long countOpen() {
        return complaintRepository.countByStatus(ComplaintStatus.OPEN);
    }

    @Transactional
    public ComplaintDto updateByAdmin(Long id, UpdateComplaintRequest request) {
        Complaint complaint = complaintRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Complaint not found"));
        complaint.setStatus(request.status());
        String note = request.adminNote() != null ? request.adminNote().trim() : null;
        complaint.setAdminNote(note == null || note.isEmpty() ? null : note);
        if (request.status() == ComplaintStatus.RESOLVED) {
            if (complaint.getResolvedAt() == null) {
                complaint.setResolvedAt(Instant.now());
            }
        } else {
            complaint.setResolvedAt(null);
        }
        return toDto(complaintRepository.save(complaint));
    }

    @Transactional
    public void deleteByAdmin(Long id) {
        if (!complaintRepository.existsById(id)) {
            throw new ResourceNotFoundException("Complaint not found");
        }
        complaintRepository.deleteById(id);
    }

    private ComplaintDto toDto(Complaint c) {
        boolean anon = c.isAnonymous() || c.getSubmittedBy() == null;
        String name = "Anonymous";
        String memberCode = null;
        String username = null;
        if (!anon) {
            User u = c.getSubmittedBy();
            username = u.getUsername();
            if (u.getMember() != null) {
                name = u.getMember().getFullName();
                memberCode = u.getMember().getMemberCode();
            } else {
                name = u.getUsername();
            }
        }
        return new ComplaintDto(
                c.getId(),
                c.getCategory(),
                c.getSubject(),
                c.getMessage(),
                anon,
                name,
                memberCode,
                username,
                c.getStatus(),
                c.getAdminNote(),
                c.getResolvedAt(),
                c.getCreatedAt(),
                c.getUpdatedAt());
    }
}
