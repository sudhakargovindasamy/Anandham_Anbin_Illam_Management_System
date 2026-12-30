package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.MonthlyExpenseSummary;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MonthlyExpenseSummaryRepository extends JpaRepository<MonthlyExpenseSummary, String> {

    List<MonthlyExpenseSummary> findAllByOrderByExpenseMonthDesc();
}
