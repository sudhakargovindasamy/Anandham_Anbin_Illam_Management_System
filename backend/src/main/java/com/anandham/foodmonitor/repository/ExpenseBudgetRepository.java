package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.ExpenseBudget;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseBudgetRepository extends JpaRepository<ExpenseBudget, Long> {
    Optional<ExpenseBudget> findByBudgetMonth(String budgetMonth);
}
