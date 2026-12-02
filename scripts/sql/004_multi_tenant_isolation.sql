-- 1. Extend restaurants with human-friendly join code & subscription tier
ALTER TABLE restaurants
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS subscription_plan text NOT NULL DEFAULT 'starter',
  ADD COLUMN IF NOT EXISTS subscription_status text NOT NULL DEFAULT 'active';

CREATE UNIQUE INDEX IF NOT EXISTS restaurants_code_unique
  ON restaurants (upper(code))
  WHERE code IS NOT NULL;

-- 2. Extend user_role enum safely (adds waiter and super_admin if absent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'waiter') THEN
    ALTER TYPE user_role ADD VALUE 'waiter';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'super_admin') THEN
    ALTER TYPE user_role ADD VALUE 'super_admin';
  END IF;
END
$$;

-- 3. Staff invites table
CREATE TABLE IF NOT EXISTS staff_invites (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  role text NOT NULL,
  created_by_user_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_invites_restaurant_idx ON staff_invites (restaurant_id);

-- 4. Device pairing codes & active device tokens
CREATE TABLE IF NOT EXISTS device_pairing_codes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  claimed_at timestamptz,
  device_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_pairing_restaurant_idx ON device_pairing_codes (restaurant_id);

CREATE TABLE IF NOT EXISTS device_tokens (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  table_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  revoked_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_tokens_device_idx ON device_tokens (device_id);

-- 5. Append-only security & tenant audit log
CREATE TABLE IF NOT EXISTS audit_logs (
  id text PRIMARY KEY,
  restaurant_id text,
  actor_user_id text,
  actor_role text,
  action text NOT NULL,
  target_type text,
  target_id text,
  outcome text NOT NULL DEFAULT 'allow',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_restaurant_created_idx ON audit_logs (restaurant_id, created_at DESC);

-- 6. Enforce RLS + FORCE RLS on tenant tables
-- Note: Connection role must NOT bypass RLS (or must run through set_config per tx).
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.restaurant_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.is_super_admin', true), 'false') = 'true'
$$;

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'users', 'sessions', 'areas', 'tables', 'categories', 'menu_items',
    'table_sessions', 'devices', 'device_heartbeats', 'orders',
    'order_events', 'reservations', 'bills', 'payments', 'refunds',
    'waiter_calls', 'notifications', 'app_documents', 'staff_attendance',
    'loyalty_settings', 'loyalty_customers', 'loyalty_rewards',
    'loyalty_transactions', 'loyalty_redemptions', 'loyalty_bill_links',
    'payment_intents', 'staff_invites', 'device_pairing_codes', 'device_tokens'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I FOR ALL USING (app_is_super_admin() OR restaurant_id = app_current_tenant()) WITH CHECK (app_is_super_admin() OR restaurant_id = app_current_tenant())',
      tbl
    );
  END LOOP;
END
$$;