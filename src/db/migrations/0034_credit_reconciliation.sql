-- A timeout does not prove that the provider waived the charge.
ALTER TABLE budget_ledger DROP CONSTRAINT budget_ledger_status_check,
  ADD CONSTRAINT budget_ledger_status_check
    CHECK (status IN ('reserved', 'settled', 'refunded', 'unconfirmed'));
CREATE INDEX budget_ledger_expiry ON budget_ledger (created_at, id)
  WHERE status = 'reserved';
