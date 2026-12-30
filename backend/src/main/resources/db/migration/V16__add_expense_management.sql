CREATE TABLE IF NOT EXISTS expense_budgets (
    id BIGSERIAL PRIMARY KEY,
    budget_month VARCHAR(7) NOT NULL UNIQUE,
    allocated_amount NUMERIC(12, 2) NOT NULL CHECK (allocated_amount >= 0),
    notes VARCHAR(500),
    updated_by_user_id BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expense_entries (
    id BIGSERIAL PRIMARY KEY,
    expense_month VARCHAR(7) NOT NULL,
    expense_date DATE NOT NULL,
    title VARCHAR(180) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    payment_source VARCHAR(30) NOT NULL DEFAULT 'ALLOCATED',
    paid_by_member_id BIGINT NULL REFERENCES members(id),
    reimbursed BOOLEAN NOT NULL DEFAULT FALSE,
    reimbursed_at TIMESTAMPTZ NULL,
    notes VARCHAR(500),
    created_by_user_id BIGINT NOT NULL REFERENCES users(id),
    updated_by_user_id BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_entries_month_date
    ON expense_entries (expense_month, expense_date);

CREATE INDEX IF NOT EXISTS idx_expense_entries_paid_by_member
    ON expense_entries (paid_by_member_id);
