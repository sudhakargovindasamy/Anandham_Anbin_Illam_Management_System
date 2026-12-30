ALTER TABLE users
    ADD COLUMN IF NOT EXISTS finance_manager BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_single_finance_manager
    ON users (finance_manager)
    WHERE finance_manager = TRUE;
