-- Restaurant management for the Platform Super Admin.
-- Additive and idempotent: safe to run more than once, no data is dropped.
-- Run this OR `drizzle-kit generate` + `migrate` after editing schema.ts, not both.

ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS address        text,
  ADD COLUMN IF NOT EXISTS plan           text        NOT NULL DEFAULT 'starter',
  ADD COLUMN IF NOT EXISTS active         boolean     NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS devices_needed integer     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deleted_at     timestamptz;

DO $$
BEGIN
  ALTER TABLE restaurants
    ADD CONSTRAINT restaurants_plan_check
    CHECK (plan IN ('starter', 'growth', 'pro', 'enterprise'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS restaurants_deleted_idx ON restaurants (deleted_at);
CREATE INDEX IF NOT EXISTS restaurants_plan_idx    ON restaurants (plan);

-- Case-insensitive uniqueness for sign-in emails (the old index is case-sensitive).
-- If this fails, you have legacy rows that differ only by case: fix those rows first.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique ON users (lower(email));