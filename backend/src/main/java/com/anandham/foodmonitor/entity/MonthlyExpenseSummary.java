package com.anandham.foodmonitor.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "monthly_expense_summaries")
public class MonthlyExpenseSummary {

    @Id
    @Column(name = "expense_month", length = 7, nullable = false)
    private String expenseMonth;

    @Column(name = "allocated_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal allocatedAmount = BigDecimal.ZERO;

    @Column(name = "budget_notes", length = 500)
    private String budgetNotes;

    @Column(name = "total_spent", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalSpent = BigDecimal.ZERO;

    @Column(name = "allocated_spent", nullable = false, precision = 12, scale = 2)
    private BigDecimal allocatedSpent = BigDecimal.ZERO;

    @Column(name = "member_own_spent", nullable = false, precision = 12, scale = 2)
    private BigDecimal memberOwnSpent = BigDecimal.ZERO;

    @Column(name = "member_own_pending", nullable = false, precision = 12, scale = 2)
    private BigDecimal memberOwnPending = BigDecimal.ZERO;

    @Column(name = "member_own_reimbursed", nullable = false, precision = 12, scale = 2)
    private BigDecimal memberOwnReimbursed = BigDecimal.ZERO;

    @Column(name = "remaining_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal remainingAmount = BigDecimal.ZERO;

    @Column(name = "over_budget_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal overBudgetAmount = BigDecimal.ZERO;

    @Column(name = "entry_count", nullable = false)
    private int entryCount;

    @Column(name = "weekly_breakdown_json", columnDefinition = "TEXT")
    private String weeklyBreakdownJson;

    @Column(name = "member_contributions_json", columnDefinition = "TEXT")
    private String memberContributionsJson;

    @Column(name = "archived_reason", nullable = false, length = 60)
    private String archivedReason = "AUTO_SYNC";

    @Column(name = "archived_at", nullable = false)
    private Instant archivedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (this.archivedAt == null) {
            this.archivedAt = now;
        }
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public String getExpenseMonth() {
        return expenseMonth;
    }

    public void setExpenseMonth(String expenseMonth) {
        this.expenseMonth = expenseMonth;
    }

    public BigDecimal getAllocatedAmount() {
        return allocatedAmount;
    }

    public void setAllocatedAmount(BigDecimal allocatedAmount) {
        this.allocatedAmount = allocatedAmount;
    }

    public String getBudgetNotes() {
        return budgetNotes;
    }

    public void setBudgetNotes(String budgetNotes) {
        this.budgetNotes = budgetNotes;
    }

    public BigDecimal getTotalSpent() {
        return totalSpent;
    }

    public void setTotalSpent(BigDecimal totalSpent) {
        this.totalSpent = totalSpent;
    }

    public BigDecimal getAllocatedSpent() {
        return allocatedSpent;
    }

    public void setAllocatedSpent(BigDecimal allocatedSpent) {
        this.allocatedSpent = allocatedSpent;
    }

    public BigDecimal getMemberOwnSpent() {
        return memberOwnSpent;
    }

    public void setMemberOwnSpent(BigDecimal memberOwnSpent) {
        this.memberOwnSpent = memberOwnSpent;
    }

    public BigDecimal getMemberOwnPending() {
        return memberOwnPending;
    }

    public void setMemberOwnPending(BigDecimal memberOwnPending) {
        this.memberOwnPending = memberOwnPending;
    }

    public BigDecimal getMemberOwnReimbursed() {
        return memberOwnReimbursed;
    }

    public void setMemberOwnReimbursed(BigDecimal memberOwnReimbursed) {
        this.memberOwnReimbursed = memberOwnReimbursed;
    }

    public BigDecimal getRemainingAmount() {
        return remainingAmount;
    }

    public void setRemainingAmount(BigDecimal remainingAmount) {
        this.remainingAmount = remainingAmount;
    }

    public BigDecimal getOverBudgetAmount() {
        return overBudgetAmount;
    }

    public void setOverBudgetAmount(BigDecimal overBudgetAmount) {
        this.overBudgetAmount = overBudgetAmount;
    }

    public int getEntryCount() {
        return entryCount;
    }

    public void setEntryCount(int entryCount) {
        this.entryCount = entryCount;
    }

    public String getWeeklyBreakdownJson() {
        return weeklyBreakdownJson;
    }

    public void setWeeklyBreakdownJson(String weeklyBreakdownJson) {
        this.weeklyBreakdownJson = weeklyBreakdownJson;
    }

    public String getMemberContributionsJson() {
        return memberContributionsJson;
    }

    public void setMemberContributionsJson(String memberContributionsJson) {
        this.memberContributionsJson = memberContributionsJson;
    }

    public String getArchivedReason() {
        return archivedReason;
    }

    public void setArchivedReason(String archivedReason) {
        this.archivedReason = archivedReason;
    }

    public Instant getArchivedAt() {
        return archivedAt;
    }

    public void setArchivedAt(Instant archivedAt) {
        this.archivedAt = archivedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
