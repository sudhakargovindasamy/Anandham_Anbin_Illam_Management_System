package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.BillRecord;
import com.anandham.foodmonitor.entity.BillStatus;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BillRecordRepository extends JpaRepository<BillRecord, Long>, JpaSpecificationExecutor<BillRecord> {

    List<BillRecord> findByUploadedByUserIdOrderByBillDateDescCreatedAtDesc(Long uploadedByUserId);

    List<BillRecord> findByBillDateBetweenOrderByBillDateDescCreatedAtDesc(LocalDate startDate, LocalDate endDate);

    List<BillRecord> findByBillDateAndStatus(LocalDate billDate, BillStatus status);

    List<BillRecord> findByBillDateAndStatusNot(LocalDate billDate, BillStatus status);

    List<BillRecord> findByReceiptImageHashAndStatusNot(String receiptImageHash, BillStatus status);

    @Modifying
    @Query("UPDATE BillRecord b SET b.receiptImage = NULL WHERE b.billDate < :cutoff AND b.receiptImage IS NOT NULL")
    int clearReceiptImagesBefore(@Param("cutoff") LocalDate cutoff);

    @Modifying
    @Query("UPDATE BillRecord b SET b.receiptImage = NULL WHERE b.billDate BETWEEN :start AND :end AND b.receiptImage IS NOT NULL")
    int clearReceiptImagesInRange(@Param("start") LocalDate start, @Param("end") LocalDate end);

    @Modifying
    @Query("DELETE FROM BillRecord b WHERE b.billDate < :cutoff")
    int deleteBillsBefore(@Param("cutoff") LocalDate cutoff);

    @Modifying
    @Query("DELETE FROM BillRecord b WHERE b.billDate BETWEEN :start AND :end")
    int deleteBillsInRange(@Param("start") LocalDate start, @Param("end") LocalDate end);

    @Modifying
    @Query("UPDATE BillRecord b SET b.expenseEntry = NULL WHERE b.expenseEntry.id = :expenseEntryId")
    int clearExpenseEntryReference(@Param("expenseEntryId") Long expenseEntryId);
}
