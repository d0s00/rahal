-- CreateTable: WalletDepositRequest (Pending user deposit requests requiring Admin verification)
CREATE TABLE IF NOT EXISTS "wallet_deposit_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "amount_egp" DECIMAL(12,2) NOT NULL,
    "method" "PayoutMethod" NOT NULL DEFAULT 'INSTAPAY',
    "sender_identifier" VARCHAR(120) NOT NULL,
    "transaction_ref" VARCHAR(100),
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "admin_notes" TEXT,
    "processed_by_id" UUID,
    "processed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_deposit_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "wallet_deposit_requests_user_id_status_idx" ON "wallet_deposit_requests"("user_id", "status");
CREATE INDEX IF NOT EXISTS "wallet_deposit_requests_user_id_created_at_idx" ON "wallet_deposit_requests"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_deposit_requests_status_created_at_idx" ON "wallet_deposit_requests"("status", "created_at");

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "wallet_deposit_requests"
        ADD CONSTRAINT "wallet_deposit_requests_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "wallet_deposit_requests"
        ADD CONSTRAINT "wallet_deposit_requests_processed_by_id_fkey"
        FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
