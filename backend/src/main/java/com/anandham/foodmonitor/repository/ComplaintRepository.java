package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.Complaint;
import com.anandham.foodmonitor.entity.ComplaintStatus;
import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ComplaintRepository extends JpaRepository<Complaint, Long> {

    @EntityGraph(attributePaths = {"submittedBy", "submittedBy.member"})
    List<Complaint> findAllByOrderByCreatedAtDesc();

    @EntityGraph(attributePaths = {"submittedBy", "submittedBy.member"})
    List<Complaint> findByStatusOrderByCreatedAtDesc(ComplaintStatus status);

    long countByStatus(ComplaintStatus status);
}
