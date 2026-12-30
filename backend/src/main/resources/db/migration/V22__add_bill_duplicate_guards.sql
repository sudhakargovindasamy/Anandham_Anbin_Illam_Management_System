ALTER TABLE bill_records
    ADD COLUMN IF NOT EXISTS receipt_image_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS bill_number VARCHAR(80);

CREATE INDEX IF NOT EXISTS idx_bill_records_image_hash
    ON bill_records (receipt_image_hash);

CREATE INDEX IF NOT EXISTS idx_bill_records_date_amount
    ON bill_records (bill_date, total_amount);
