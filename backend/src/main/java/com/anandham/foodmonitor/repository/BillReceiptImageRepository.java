package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.BillReceiptImage;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BillReceiptImageRepository extends JpaRepository<BillReceiptImage, Long> {

    Optional<BillReceiptImage> findByBillId(Long billId);

    List<BillReceiptImage> findByBillIdIn(Collection<Long> billIds);

    @Modifying
    @Query("DELETE FROM BillReceiptImage r WHERE r.bill.billDate < :cutoff")
    int deleteByBillDateBefore(@Param("cutoff") LocalDate cutoff);

    @Modifying
    @Query("DELETE FROM BillReceiptImage r WHERE r.bill.billDate BETWEEN :start AND :end")
    int deleteByBillDateBetween(@Param("start") LocalDate start, @Param("end") LocalDate end);
}
