CREATE TABLE IF NOT EXISTS bill_receipt_images (
    id BIGSERIAL PRIMARY KEY,
    bill_id BIGINT NOT NULL UNIQUE REFERENCES bill_records(id) ON DELETE CASCADE,
    receipt_image TEXT NOT NULL,
    size_bytes INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bill_receipt_images_bill_id
    ON bill_receipt_images (bill_id);

INSERT INTO bill_receipt_images (bill_id, receipt_image, size_bytes)
SELECT id, receipt_image, LENGTH(receipt_image)
FROM bill_records
WHERE receipt_image IS NOT NULL AND receipt_image <> ''
ON CONFLICT (bill_id) DO NOTHING;

UPDATE bill_records
SET receipt_image = NULL
WHERE receipt_image IS NOT NULL;
