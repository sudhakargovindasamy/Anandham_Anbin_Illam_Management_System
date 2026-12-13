package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.BillRecord;
import com.anandham.foodmonitor.entity.BillStatus;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface BillRecordRepository extends JpaRepository<BillRecord, Long>, JpaSpecificationExecutor<BillRecord> {

    List<BillRecord> findByUploadedByUserIdOrderByBillDateDescCreatedAtDesc(Long uploadedByUserId);

    List<BillRecord> findByBillDateBetweenOrderByBillDateDescCreatedAtDesc(LocalDate startDate, LocalDate endDate);

    List<BillRecord> findByBillDateAndStatus(LocalDate billDate, BillStatus status);
}
