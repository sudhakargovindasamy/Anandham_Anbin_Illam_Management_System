package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.BillShop;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BillShopRepository extends JpaRepository<BillShop, Long> {

    List<BillShop> findAllByOrderByNameAsc();

    boolean existsByNameIgnoreCase(String name);
}
