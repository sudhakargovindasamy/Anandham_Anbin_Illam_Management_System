CREATE INDEX IF NOT EXISTS idx_users_lower_username
    ON users (LOWER(username));

CREATE INDEX IF NOT EXISTS idx_cooking_assignments_date
    ON cooking_assignments (assignment_date);

CREATE INDEX IF NOT EXISTS idx_cleaning_assignments_date_status
    ON cleaning_assignments (assignment_date, status);

CREATE INDEX IF NOT EXISTS idx_food_records_date
    ON food_records (assignment_date);
