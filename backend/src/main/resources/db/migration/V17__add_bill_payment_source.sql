ALTER TABLE bill_records
    ADD COLUMN IF NOT EXISTS payment_source VARCHAR(30) NOT NULL DEFAULT 'ALLOCATED';

ALTER TABLE bill_records
    ADD COLUMN IF NOT EXISTS expense_entry_id BIGINT NULL REFERENCES expense_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bill_records_payment_source
    ON bill_records (payment_source);

CREATE INDEX IF NOT EXISTS idx_bill_records_expense_entry
    ON bill_records (expense_entry_id);
