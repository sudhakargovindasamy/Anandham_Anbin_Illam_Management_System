ALTER TABLE bill_records
    ADD COLUMN IF NOT EXISTS custom_category VARCHAR(120);
