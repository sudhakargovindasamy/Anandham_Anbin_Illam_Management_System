package com.anandham.foodmonitor.repository;

import com.anandham.foodmonitor.entity.ExpenseEntry;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseEntryRepository extends JpaRepository<ExpenseEntry, Long> {
    List<ExpenseEntry> findByExpenseMonthOrderByExpenseDateDescIdDesc(String expenseMonth);
}
