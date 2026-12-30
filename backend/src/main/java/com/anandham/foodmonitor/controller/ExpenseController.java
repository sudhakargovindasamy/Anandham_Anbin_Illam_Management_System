package com.anandham.foodmonitor.controller;

import com.anandham.foodmonitor.dto.ExpenseEntryDto;
import com.anandham.foodmonitor.dto.ExpenseEntryRequest;
import com.anandham.foodmonitor.dto.ExpenseSummaryDto;
import com.anandham.foodmonitor.dto.MemberSummaryDto;
import com.anandham.foodmonitor.dto.UpsertExpenseBudgetRequest;
import com.anandham.foodmonitor.service.ExpenseService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/expenses")
@Tag(name = "Food Expense Tracker", description = "Monthly budget allocation, weekly/monthly spending, and member extra contributions (Admin editable, Member view-only)")
public class ExpenseController {

    private final ExpenseService expenseService;

    public ExpenseController(ExpenseService expenseService) {
        this.expenseService = expenseService;
    }

    @GetMapping("/summary")
    @Operation(summary = "View monthly food budget, weekly breakdown, contributions, and entries (MEMBER and ADMIN)")
    public ResponseEntity<ExpenseSummaryDto> getSummary(@RequestParam(required = false) String month) {
        return ResponseEntity.ok(expenseService.getSummary(month));
    }

    @GetMapping("/members")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "List active members for expense editing (ADMIN or Finance Manager)")
    public ResponseEntity<List<MemberSummaryDto>> listActiveMembers() {
        return ResponseEntity.ok(expenseService.listActiveMemberSummaries());
    }

    @PutMapping("/budget/{month}")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "Set or update the monthly food budget allocation (ADMIN or Finance Manager)")
    public ResponseEntity<ExpenseSummaryDto> upsertBudget(
            @PathVariable String month,
            @Valid @RequestBody UpsertExpenseBudgetRequest request) {
        return ResponseEntity.ok(expenseService.upsertBudget(month, request));
    }

    @PostMapping("/entries")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "Add a food expense entry (ADMIN or Finance Manager)")
    public ResponseEntity<ExpenseEntryDto> createEntry(@Valid @RequestBody ExpenseEntryRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(expenseService.createEntry(request));
    }

    @PutMapping("/entries/{id}")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "Edit a food expense entry (ADMIN or Finance Manager)")
    public ResponseEntity<ExpenseEntryDto> updateEntry(
            @PathVariable Long id,
            @Valid @RequestBody ExpenseEntryRequest request) {
        return ResponseEntity.ok(expenseService.updateEntry(id, request));
    }

    @PatchMapping("/entries/{id}/reimbursed")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "Mark a member own-money expense as reimbursed or pending (ADMIN or Finance Manager)")
    public ResponseEntity<ExpenseEntryDto> updateReimbursed(
            @PathVariable Long id,
            @RequestBody Map<String, Boolean> body) {
        boolean reimbursed = body != null && Boolean.TRUE.equals(body.get("reimbursed"));
        return ResponseEntity.ok(expenseService.updateReimbursed(id, reimbursed));
    }

    @DeleteMapping("/entries/{id}")
    @PreAuthorize("@currentUserService.canManageFinance()")
    @Operation(summary = "Delete a food expense entry (ADMIN or Finance Manager)")
    public ResponseEntity<Void> deleteEntry(@PathVariable Long id) {
        expenseService.deleteEntry(id);
        return ResponseEntity.noContent().build();
    }
}
