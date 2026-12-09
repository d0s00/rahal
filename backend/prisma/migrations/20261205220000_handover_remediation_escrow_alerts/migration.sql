-- Additive enums for dispute-frozen rent escrow and explicit wallet deposits
ALTER TYPE "RentEscrowStatus" ADD VALUE IF NOT EXISTS 'FROZEN_FOR_DISPUTE';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'WALLET_DEPOSIT';

-- Moderation triage & source tracking columns for security alert review
ALTER TABLE "booking_inquiries"
  ADD COLUMN IF NOT EXISTS "review_status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS "reviewed_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "reviewed_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "admin_action" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "admin_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "source" VARCHAR(30) NOT NULL DEFAULT 'INQUIRY_CHAT';

CREATE INDEX IF NOT EXISTS "booking_inquiries_is_flagged_review_status_created_at_idx"
  ON "booking_inquiries"("is_flagged", "review_status", "created_at");

-- Clamp any legacy negative balances prior to adding DB-level invariants
UPDATE "users"
SET
  "available_wallet_balance" = GREATEST(0, "available_wallet_balance"),
  "escrow_held_balance" = GREATEST(0, "escrow_held_balance"),
  "withdrawn_balance" = GREATEST(0, "withdrawn_balance")
WHERE "available_wallet_balance" < 0
   OR "escrow_held_balance" < 0
   OR "withdrawn_balance" < 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_wallet_balances_non_negative_chk'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_wallet_balances_non_negative_chk"
      CHECK (
        "available_wallet_balance" >= 0
        AND "escrow_held_balance" >= 0
        AND "withdrawn_balance" >= 0
      );
  END IF;
END $$;
