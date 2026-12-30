-- FinanCore — Migración inicial PostgreSQL / Supabase con RLS estricto por propietario.
-- Todas las cantidades monetarias utilizan BIGINT en unidades mínimas (nunca FLOAT/DOUBLE).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('asset','liability','equity','income','expense')),
  normal_side TEXT NOT NULL CHECK (normal_side IN ('debit','credit')),
  is_system BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.accounts (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  liquidity TEXT NOT NULL CHECK (liquidity IN ('liquid','restricted','invested','liability')),
  currency TEXT NOT NULL,
  institution TEXT NOT NULL DEFAULT '',
  opening_balance_minor BIGINT NOT NULL DEFAULT 0,
  opening_date DATE NOT NULL,
  credit_limit_minor BIGINT,
  chart_code TEXT NOT NULL REFERENCES public.chart_of_accounts(code),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  operation_id UUID NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  reference_type TEXT NOT NULL,
  reference_id UUID NOT NULL,
  entry_date DATE NOT NULL,
  description TEXT NOT NULL,
  valuation_currency TEXT NOT NULL,
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reversal_of_entry_id UUID REFERENCES public.journal_entries(id),
  status TEXT NOT NULL CHECK (status IN ('posted','reversed')) DEFAULT 'posted',
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  operation_id UUID NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.journal_lines (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  entry_id UUID NOT NULL REFERENCES public.journal_entries(id),
  chart_code TEXT NOT NULL REFERENCES public.chart_of_accounts(code),
  account_id UUID REFERENCES public.accounts(id),
  side TEXT NOT NULL CHECK (side IN ('debit','credit')),
  original_amount_minor BIGINT NOT NULL CHECK (original_amount_minor > 0),
  original_currency TEXT NOT NULL,
  valuation_amount_minor BIGINT NOT NULL CHECK (valuation_amount_minor > 0),
  valuation_currency TEXT NOT NULL,
  exchange_rate_decimal TEXT NOT NULL,
  rate_date DATE NOT NULL,
  memo TEXT NOT NULL DEFAULT ''
);

-- Tablas de sincronización incremental e idempotente
CREATE TABLE IF NOT EXISTS public.sync_outbox_log (
  operation_id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  device_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  payload JSONB NOT NULL,
  checksum TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_owner_updated ON public.sync_outbox_log (owner_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON public.journal_lines (entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON public.journal_lines (account_id);

-- Row Level Security (RLS) estricto: un único propietario autenticado accede a sus registros.
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_outbox_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY accounts_owner_policy ON public.accounts
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY journal_entries_owner_policy ON public.journal_entries
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY journal_lines_owner_policy ON public.journal_lines
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY sync_log_owner_policy ON public.sync_outbox_log
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Trigger diferido para garantizar cuadre de doble entrada al confirmar la transacción.
CREATE OR REPLACE FUNCTION public.check_journal_entry_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_debit BIGINT;
  v_credit BIGINT;
BEGIN
  SELECT
    COALESCE(SUM(CASE WHEN side = 'debit' THEN valuation_amount_minor ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN side = 'credit' THEN valuation_amount_minor ELSE 0 END), 0)
  INTO v_debit, v_credit
  FROM public.journal_lines
  WHERE entry_id = NEW.entry_id;

  IF v_debit != v_credit THEN
    RAISE EXCEPTION 'El asiento % no cuadra: Debe=% != Haber=%', NEW.entry_id, v_debit, v_credit;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_journal_balance ON public.journal_lines;
CREATE CONSTRAINT TRIGGER trg_check_journal_balance
  AFTER INSERT OR UPDATE ON public.journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.check_journal_entry_balance();
