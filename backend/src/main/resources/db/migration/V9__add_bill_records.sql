CREATE TABLE IF NOT EXISTS bill_records (
    id BIGSERIAL PRIMARY KEY,
    uploaded_by_user_id BIGINT NOT NULL REFERENCES users(id),
    uploaded_by_member_id BIGINT NULL REFERENCES members(id),
    bill_date DATE NOT NULL,
    vendor_name VARCHAR(160) NOT NULL,
    category VARCHAR(40) NOT NULL,
    total_amount NUMERIC(12, 2) NOT NULL,
    items_summary TEXT,
    ocr_raw_text TEXT,
    receipt_image TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW',
    admin_notes VARCHAR(500),
    reviewed_by_user_id BIGINT NULL REFERENCES users(id),
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bill_records_bill_date
    ON bill_records (bill_date);

CREATE INDEX IF NOT EXISTS idx_bill_records_category
    ON bill_records (category);

CREATE INDEX IF NOT EXISTS idx_bill_records_status
    ON bill_records (status);

CREATE INDEX IF NOT EXISTS idx_bill_records_uploaded_by_user
    ON bill_records (uploaded_by_user_id);
