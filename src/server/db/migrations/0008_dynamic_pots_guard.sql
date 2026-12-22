-- Additive safety guards. Never updates or deletes existing pots or ledger history.
-- Apply in a staging DB first with npm run db:migrate:safe.
CREATE OR REPLACE FUNCTION guard_pot_archive() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.archived_at IS NULL AND NEW.archived_at IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM ledger_balances
      WHERE business_id = OLD.business_id AND account = 'POT:' || OLD.id AND balance_paise <> 0
    ) OR COALESCE((
      SELECT SUM(amount_paise) FROM ledger_entries
      WHERE business_id = OLD.business_id AND account = 'POT:' || OLD.id
    ), 0) <> 0 THEN
      RAISE EXCEPTION 'Cannot archive a pot with a nonzero balance';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS guard_pot_archive_trigger ON pots;
--> statement-breakpoint
CREATE TRIGGER guard_pot_archive_trigger BEFORE UPDATE OF archived_at ON pots
FOR EACH ROW EXECUTE FUNCTION guard_pot_archive();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION guard_archived_pot_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  archived timestamptz;
BEGIN
  IF left(NEW.account, 4) = 'POT:' AND NEW.balance_paise <> 0 THEN
    SELECT archived_at INTO archived FROM pots
      WHERE business_id = NEW.business_id AND id = substring(NEW.account FROM 5)
      FOR UPDATE;
    IF NOT FOUND OR archived IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot fund a missing or archived pot';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS guard_archived_pot_balance_trigger ON ledger_balances;
--> statement-breakpoint
CREATE TRIGGER guard_archived_pot_balance_trigger BEFORE INSERT OR UPDATE OF balance_paise ON ledger_balances
FOR EACH ROW EXECUTE FUNCTION guard_archived_pot_balance();
