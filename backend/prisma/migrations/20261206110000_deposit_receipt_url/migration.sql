-- AlterTable: optional transfer receipt screenshot URL on wallet_deposit_requests
ALTER TABLE "wallet_deposit_requests" ADD COLUMN IF NOT EXISTS "receipt_url" TEXT;
