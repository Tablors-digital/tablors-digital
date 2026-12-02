-- Additive only: safe to run on a database that already has data.
-- 1. Roles that scripts/sql/004 may not have applied yet (no-ops if present).
ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'waiter';--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'super_admin';--> statement-breakpoint

-- 2. Username sign-in for restaurant owner / kitchen accounts.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_unique"
  ON "users" (lower("username"))
  WHERE "username" IS NOT NULL;--> statement-breakpoint

-- 3. Single-use, expiring password-reset tokens (SHA-256 of the emailed token only).
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_hash_unique"
  ON "password_reset_tokens" ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_idx"
  ON "password_reset_tokens" ("user_id", "created_at");--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ENABLE ROW LEVEL SECURITY;
