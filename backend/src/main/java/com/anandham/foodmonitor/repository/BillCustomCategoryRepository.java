package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.BillCustomCategory;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BillCustomCategoryRepository extends JpaRepository<BillCustomCategory, Long> {

    List<BillCustomCategory> findAllByOrderByNameAsc();

    boolean existsByNameIgnoreCase(String name);
}
