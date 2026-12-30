CREATE TABLE IF NOT EXISTS cooking_team_templates (
    id BIGSERIAL PRIMARY KEY,
    team_order INT NOT NULL UNIQUE,
    created_by_user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cooking_team_template_members (
    id BIGSERIAL PRIMARY KEY,
    template_id BIGINT NOT NULL REFERENCES cooking_team_templates(id) ON DELETE CASCADE,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    slot_order SMALLINT NOT NULL CHECK (slot_order BETWEEN 1 AND 3),
    CONSTRAINT uq_cooking_template_member UNIQUE (template_id, member_id),
    CONSTRAINT uq_cooking_template_slot UNIQUE (template_id, slot_order)
);

CREATE INDEX IF NOT EXISTS idx_cooking_team_template_members_member
    ON cooking_team_template_members (member_id);
