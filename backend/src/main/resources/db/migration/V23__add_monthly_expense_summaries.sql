CREATE TABLE IF NOT EXISTS monthly_expense_summaries (
    expense_month VARCHAR(7) PRIMARY KEY,
    allocated_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    budget_notes VARCHAR(500),
    total_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
    allocated_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
    member_own_spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
    member_own_pending NUMERIC(12, 2) NOT NULL DEFAULT 0,
    member_own_reimbursed NUMERIC(12, 2) NOT NULL DEFAULT 0,
    remaining_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    over_budget_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    entry_count INT NOT NULL DEFAULT 0,
    weekly_breakdown_json TEXT,
    member_contributions_json TEXT,
    archived_reason VARCHAR(60) NOT NULL DEFAULT 'AUTO_SYNC',
    archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
