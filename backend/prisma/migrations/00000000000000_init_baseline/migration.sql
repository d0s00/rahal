-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('GUEST', 'HOST', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "UserType" AS ENUM ('patient', 'student', 'host', 'csr_partner', 'both');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('male', 'female');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'FLAGGED_FOR_REVIEW', 'REJECTED');

-- CreateEnum
CREATE TYPE "IntentProofType" AS ENUM ('medical_report', 'hospital_appointment', 'student_id', 'utility_bill', 'property_deed', 'commercial_register', 'national_id_only_fallback');

-- CreateEnum
CREATE TYPE "UnitType" AS ENUM ('private_room', 'shared_room', 'entire_apartment', 'hotel_bed');

-- CreateEnum
CREATE TYPE "AllowedGender" AS ENUM ('male_only', 'female_only', 'families_only', 'any');

-- CreateEnum
CREATE TYPE "PropertyAvailabilityStatus" AS ENUM ('AVAILABLE', 'PENDING_APPROVAL', 'BOOKED', 'BLOCKED_BY_HOST');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('AWAITING_HOST_APPROVAL', 'CONFIRMED', 'CHECKED_IN', 'CHECKOUT_PENDING_INSPECTION', 'COMPLETED', 'CANCELLED', 'DISPUTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RentEscrowStatus" AS ENUM ('AUTHORIZED_HOLD', 'CAPTURED_IN_ESCROW', 'RELEASED_TO_HOST', 'REFUNDED_TO_GUEST');

-- CreateEnum
CREATE TYPE "DepositHoldStatus" AS ENUM ('AUTHORIZED_HOLD', 'AUTO_RELEASED', 'PARTIALLY_DEDUCTED', 'FROZEN_FOR_DISPUTE', 'CAPTURED_FOR_DAMAGES');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('PREAUTH_HOLD', 'HOLD_VOID', 'ESCROW_CAPTURE', 'RENT_RELEASE_TO_HOST', 'PLATFORM_COMMISSION', 'DEPOSIT_REFUND', 'DEPOSIT_DAMAGE_CAPTURE', 'GUEST_CANCELLATION_PENALTY', 'HOST_PENALTY_DEBIT', 'GUEST_COMPENSATION_CREDIT', 'FULL_REFUND', 'PRO_RATA_SETTLEMENT', 'DISPUTE_ARBITRATION_SETTLEMENT', 'PAYOUT_DISBURSEMENT', 'CSR_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_GUEST_REFUND', 'RESOLVED_HOST_RELEASE', 'RESOLVED_SPLIT_50_50', 'REJECTED');

-- CreateEnum
CREATE TYPE "DisputeResolutionType" AS ENUM ('FULL_REFUND_TO_GUEST', 'RELEASE_TO_HOST', 'SPLIT_50_50');

-- CreateEnum
CREATE TYPE "PayoutMethod" AS ENUM ('INSTAPAY', 'VODAFONE_CASH', 'ORANGE_CASH', 'ETISALAT_CASH', 'WE_PAY', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'PROCESSING', 'APPROVED', 'PAID', 'REJECTED');

-- CreateEnum
CREATE TYPE "DepositClaimStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED_HOST_AWARD', 'PARTIAL_SETTLEMENT', 'REJECTED_REFUND_GUEST');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "firebase_uid" VARCHAR(128) NOT NULL,
    "email" VARCHAR(120),
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "password_hash" VARCHAR(255),
    "auth_provider" VARCHAR(50) NOT NULL DEFAULT 'jwt',
    "avatar_url" TEXT,
    "phone_number" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'GUEST',
    "admin_role_tier" VARCHAR(40),
    "admin_permissions" JSONB,
    "user_type" "UserType" NOT NULL DEFAULT 'student',
    "gender" "Gender" NOT NULL DEFAULT 'male',
    "trust_score" DECIMAL(4,2) NOT NULL DEFAULT 5.00,
    "available_wallet_balance" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "escrow_held_balance" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "withdrawn_balance" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "is_kyc_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "account_status" VARCHAR(30) NOT NULL DEFAULT 'active',
    "governorate_ar" VARCHAR(80),
    "bio_ar" TEXT,
    "emergency_contact_phone" VARCHAR(30),
    "preferred_payout_method" VARCHAR(40) DEFAULT 'INSTAPAY',
    "preferred_payout_handle" VARCHAR(120),
    "bank_beneficiary_name" VARCHAR(120),
    "special_case_type" VARCHAR(40),
    "special_case_institution" VARCHAR(150),
    "special_case_doc_url" TEXT,
    "special_case_status" VARCHAR(30),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kyc_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "national_id_hash" VARCHAR(64) NOT NULL,
    "national_id_masked" VARCHAR(25) NOT NULL,
    "full_name_on_id" VARCHAR(120),
    "birth_date" VARCHAR(20),
    "governorate_on_id" VARCHAR(50),
    "gender_on_id" "Gender",
    "id_front_image_path" TEXT NOT NULL,
    "id_back_image_path" TEXT NOT NULL,
    "selfie_live_image_path" TEXT NOT NULL,
    "face_match_confidence" DECIMAL(5,2) NOT NULL DEFAULT 98.50,
    "intent_proof_type" "IntentProofType" NOT NULL DEFAULT 'national_id_only_fallback',
    "intent_proof_image_path" TEXT,
    "ocr_extracted_data" JSONB NOT NULL DEFAULT '{}',
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "verified_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "kyc_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "properties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "host_id" UUID NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "description" TEXT NOT NULL,
    "unit_type" "UnitType" NOT NULL,
    "governorate" VARCHAR(60) NOT NULL,
    "city" VARCHAR(80) NOT NULL DEFAULT 'القاهرة',
    "safe_zone_name" VARCHAR(120) NOT NULL,
    "exact_lat" DOUBLE PRECISION NOT NULL,
    "exact_lng" DOUBLE PRECISION NOT NULL,
    "obfuscated_lat" DOUBLE PRECISION NOT NULL,
    "obfuscated_lng" DOUBLE PRECISION NOT NULL,
    "encrypted_address" TEXT NOT NULL,
    "floor_number" INTEGER NOT NULL DEFAULT 1,
    "has_elevator" BOOLEAN NOT NULL DEFAULT true,
    "max_occupants" INTEGER NOT NULL DEFAULT 2,
    "allowed_gender" "AllowedGender" NOT NULL DEFAULT 'any',
    "has_hall_camera" BOOLEAN NOT NULL DEFAULT false,
    "anti_surveillance_pledge" BOOLEAN NOT NULL DEFAULT true,
    "amenities" JSONB NOT NULL DEFAULT '[]',
    "house_rules" JSONB NOT NULL DEFAULT '[]',
    "verification_video_key" TEXT,
    "nightly_price" DECIMAL(10,2) NOT NULL,
    "security_deposit" DECIMAL(10,2) NOT NULL DEFAULT 200.00,
    "is_csr_supported" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_approved" BOOLEAN NOT NULL DEFAULT true,
    "moderation_status" VARCHAR(30) NOT NULL DEFAULT 'APPROVED',
    "moderation_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "properties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "property_id" UUID NOT NULL,
    "image_url" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "property_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_availabilities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "property_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "status" "PropertyAvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "locked_until" TIMESTAMPTZ,
    "booking_id" UUID,
    "custom_price" DECIMAL(10,2),
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "property_availabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "property_comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "property_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "author_name" VARCHAR(120) NOT NULL,
    "author_role" "UserRole" NOT NULL DEFAULT 'GUEST',
    "parent_id" UUID,
    "content" TEXT NOT NULL,
    "rating" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "property_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "property_id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "check_in_date" DATE NOT NULL,
    "check_out_date" DATE NOT NULL,
    "nights_count" INTEGER NOT NULL DEFAULT 1,
    "companions_count" INTEGER NOT NULL DEFAULT 1,
    "guest_purpose" VARCHAR(120),
    "nightly_price_snapshot" DECIMAL(10,2) NOT NULL,
    "security_deposit_snapshot" DECIMAL(10,2) NOT NULL,
    "house_rules_snapshot" JSONB NOT NULL DEFAULT '[]',
    "gross_rent" DECIMAL(10,2) NOT NULL,
    "platform_fee" DECIMAL(10,2) NOT NULL,
    "net_host_rent" DECIMAL(10,2) NOT NULL,
    "security_deposit" DECIMAL(10,2) NOT NULL,
    "check_in_otp" VARCHAR(10),
    "check_in_qr_token" TEXT,
    "check_out_otp" VARCHAR(10),
    "check_out_qr_token" TEXT,
    "host_approval_expires_at" TIMESTAMPTZ,
    "inspection_expires_at" TIMESTAMPTZ,
    "actual_check_in_at" TIMESTAMPTZ,
    "actual_check_out_at" TIMESTAMPTZ,
    "is_early_checkout" BOOLEAN NOT NULL DEFAULT false,
    "status" "BookingStatus" NOT NULL DEFAULT 'AWAITING_HOST_APPROVAL',
    "rent_escrow_status" "RentEscrowStatus" NOT NULL DEFAULT 'AUTHORIZED_HOLD',
    "deposit_hold_status" "DepositHoldStatus" NOT NULL DEFAULT 'AUTHORIZED_HOLD',
    "payment_method" VARCHAR(40) NOT NULL DEFAULT 'CARD',
    "promo_coupon_code" VARCHAR(50),
    "commission_discount_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "commission_type_snapshot" VARCHAR(30) DEFAULT 'PERCENTAGE',
    "commission_rate_snapshot" DECIMAL(10,2) DEFAULT 8.00,
    "financial_snapshot_json" JSONB DEFAULT '{}',
    "escrow_release_available_at" TIMESTAMPTZ,
    "abort_reason_code" VARCHAR(60),
    "abort_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "digital_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "contract_hash_sha256" VARCHAR(128) NOT NULL,
    "legal_text_ar" TEXT NOT NULL,
    "contract_pdf_url" TEXT,
    "guest_signature_hash" VARCHAR(128) NOT NULL,
    "host_signature_hash" VARCHAR(128) NOT NULL,
    "guest_ip_address" VARCHAR(45),
    "terms_json_snapshot" JSONB NOT NULL DEFAULT '{}',
    "signed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID,
    "user_id" UUID NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount_egp" DECIMAL(12,2) NOT NULL,
    "balance_after_egp" DECIMAL(12,2) NOT NULL,
    "description_ar" TEXT NOT NULL,
    "metadata_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "initiator_id" UUID NOT NULL,
    "case_ref" VARCHAR(60),
    "incident_category" VARCHAR(60) DEFAULT 'PROPERTY_DAMAGE',
    "incident_occurred_at" TIMESTAMPTZ,
    "reason_code" VARCHAR(60) NOT NULL,
    "description" TEXT NOT NULL,
    "itemized_claims_json" JSONB NOT NULL DEFAULT '[]',
    "violated_house_rules_json" JSONB NOT NULL DEFAULT '[]',
    "respondent_defense_ar" TEXT,
    "claimed_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "evidence_image_urls" JSONB NOT NULL DEFAULT '[]',
    "police_report_number" VARCHAR(80),
    "official_police_report_number" VARCHAR(100),
    "official_police_station_ar" VARCHAR(160),
    "official_police_report_date" TIMESTAMPTZ,
    "evidence_seal_hash" VARCHAR(128),
    "evidence_bundle_hash" VARCHAR(128),
    "evidence_file_hashes" JSONB NOT NULL DEFAULT '[]',
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "resolution_type" "DisputeResolutionType",
    "admin_notes" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_inquiries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "property_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "receiver_id" UUID NOT NULL,
    "message_text" TEXT NOT NULL,
    "is_sanitized" BOOLEAN NOT NULL DEFAULT false,
    "is_flagged" BOOLEAN NOT NULL DEFAULT false,
    "flagged_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "host_id" UUID NOT NULL,
    "amount_egp" DECIMAL(12,2) NOT NULL,
    "method" "PayoutMethod" NOT NULL,
    "account_identifier" VARCHAR(120) NOT NULL,
    "fee_egp" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "receipt_url" TEXT,
    "transaction_ref" VARCHAR(100),
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "admin_notes" TEXT,
    "processed_by_id" UUID,
    "processed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payout_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposit_claims" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "host_id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "claimed_amount_egp" DECIMAL(10,2) NOT NULL,
    "resolved_amount_egp" DECIMAL(10,2),
    "description" TEXT NOT NULL,
    "evidence_photos" JSONB NOT NULL DEFAULT '[]',
    "status" "DepositClaimStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "admin_notes" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "deposit_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "csr_contributions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_user_id" UUID NOT NULL,
    "booking_id" UUID,
    "contribution_type" VARCHAR(40) NOT NULL,
    "monetary_value" DECIMAL(10,2) NOT NULL,
    "beneficiary_summary" TEXT,
    "hospital_or_university_name" VARCHAR(120),
    "tax_certificate_reference" VARCHAR(100),
    "status" VARCHAR(30) NOT NULL DEFAULT 'DELIVERED',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "csr_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "module_name" VARCHAR(60) NOT NULL,
    "target_id" VARCHAR(120),
    "metadata_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_financial_configs" (
    "id" VARCHAR(50) NOT NULL DEFAULT 'default',
    "commission_type" VARCHAR(30) NOT NULL DEFAULT 'PERCENTAGE',
    "commission_value" DECIMAL(10,2) NOT NULL DEFAULT 8.00,
    "security_deposit_mode" VARCHAR(30) NOT NULL DEFAULT 'HOST_DEFINED',
    "default_security_deposit_value" DECIMAL(10,2) NOT NULL DEFAULT 500.00,
    "min_security_deposit_egp" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "max_security_deposit_egp" DECIMAL(10,2) NOT NULL DEFAULT 50000.00,
    "csr_discount_enabled" BOOLEAN NOT NULL DEFAULT true,
    "csr_commission_discount_type" VARCHAR(30) NOT NULL DEFAULT 'PERCENTAGE',
    "csr_commission_discount_value" DECIMAL(10,2) NOT NULL DEFAULT 35.00,
    "min_payout_amount_egp" DECIMAL(10,2) NOT NULL DEFAULT 100.00,
    "max_payout_amount_egp" DECIMAL(12,2) NOT NULL DEFAULT 250000.00,
    "host_default_penalty_percent" DECIMAL(5,2) NOT NULL DEFAULT 15.00,
    "host_default_min_penalty_egp" DECIMAL(10,2) NOT NULL DEFAULT 100.00,
    "contract_title_ar" TEXT,
    "contract_law_reference_ar" TEXT,
    "contract_preamble_ar" TEXT,
    "contract_clauses" JSONB,
    "default_instapay_handle" VARCHAR(120),
    "default_vodafone_cash_phone" VARCHAR(40),
    "default_orange_cash_phone" VARCHAR(40),
    "default_etisalat_cash_phone" VARCHAR(40),
    "default_we_pay_phone" VARCHAR(40),
    "inspection_window_minutes" INTEGER DEFAULT 120,
    "host_approval_timeout_minutes" INTEGER DEFAULT 30,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "platform_financial_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" VARCHAR(60) NOT NULL DEFAULT 'SYSTEM_ALERT',
    "title_ar" VARCHAR(255) NOT NULL,
    "body_ar" TEXT NOT NULL,
    "action_url" TEXT,
    "booking_id" UUID,
    "property_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_coupons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(50) NOT NULL,
    "description_ar" TEXT NOT NULL,
    "discount_type" VARCHAR(30) NOT NULL DEFAULT 'PERCENTAGE',
    "discount_value" DECIMAL(10,2) NOT NULL,
    "max_uses" INTEGER DEFAULT 0,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "valid_from" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_until" TIMESTAMPTZ NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "promo_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_firebase_uid_key" ON "users"("firebase_uid");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_number_key" ON "users"("phone_number");

-- CreateIndex
CREATE INDEX "users_role_is_active_idx" ON "users"("role", "is_active");

-- CreateIndex
CREATE INDEX "users_account_status_idx" ON "users"("account_status");

-- CreateIndex
CREATE INDEX "users_is_kyc_verified_is_active_idx" ON "users"("is_kyc_verified", "is_active");

-- CreateIndex
CREATE INDEX "users_special_case_status_idx" ON "users"("special_case_status");

-- CreateIndex
CREATE UNIQUE INDEX "kyc_verifications_user_id_key" ON "kyc_verifications"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "kyc_verifications_national_id_hash_key" ON "kyc_verifications"("national_id_hash");

-- CreateIndex
CREATE INDEX "kyc_verifications_status_created_at_idx" ON "kyc_verifications"("status", "created_at");

-- CreateIndex
CREATE INDEX "properties_host_id_idx" ON "properties"("host_id");

-- CreateIndex
CREATE INDEX "properties_moderation_status_is_active_idx" ON "properties"("moderation_status", "is_active");

-- CreateIndex
CREATE INDEX "properties_governorate_allowed_gender_is_active_is_approved_idx" ON "properties"("governorate", "allowed_gender", "is_active", "is_approved", "nightly_price");

-- CreateIndex
CREATE INDEX "properties_obfuscated_lat_obfuscated_lng_idx" ON "properties"("obfuscated_lat", "obfuscated_lng");

-- CreateIndex
CREATE INDEX "property_images_property_id_sort_order_idx" ON "property_images"("property_id", "sort_order");

-- CreateIndex
CREATE INDEX "property_availabilities_property_id_date_status_idx" ON "property_availabilities"("property_id", "date", "status");

-- CreateIndex
CREATE INDEX "property_availabilities_status_locked_until_idx" ON "property_availabilities"("status", "locked_until");

-- CreateIndex
CREATE INDEX "property_availabilities_booking_id_idx" ON "property_availabilities"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "property_availabilities_property_id_date_key" ON "property_availabilities"("property_id", "date");

-- CreateIndex
CREATE INDEX "property_comments_property_id_created_at_idx" ON "property_comments"("property_id", "created_at");

-- CreateIndex
CREATE INDEX "property_comments_author_id_idx" ON "property_comments"("author_id");

-- CreateIndex
CREATE INDEX "property_comments_parent_id_idx" ON "property_comments"("parent_id");

-- CreateIndex
CREATE INDEX "bookings_property_id_status_idx" ON "bookings"("property_id", "status");

-- CreateIndex
CREATE INDEX "bookings_guest_id_status_idx" ON "bookings"("guest_id", "status");

-- CreateIndex
CREATE INDEX "bookings_status_created_at_idx" ON "bookings"("status", "created_at");

-- CreateIndex
CREATE INDEX "bookings_status_host_approval_expires_at_idx" ON "bookings"("status", "host_approval_expires_at");

-- CreateIndex
CREATE INDEX "bookings_status_rent_escrow_status_escrow_release_available_idx" ON "bookings"("status", "rent_escrow_status", "escrow_release_available_at");

-- CreateIndex
CREATE INDEX "bookings_check_in_date_check_out_date_idx" ON "bookings"("check_in_date", "check_out_date");

-- CreateIndex
CREATE INDEX "bookings_escrow_release_available_at_idx" ON "bookings"("escrow_release_available_at");

-- CreateIndex
CREATE UNIQUE INDEX "digital_contracts_booking_id_key" ON "digital_contracts"("booking_id");

-- CreateIndex
CREATE INDEX "digital_contracts_contract_hash_sha256_idx" ON "digital_contracts"("contract_hash_sha256");

-- CreateIndex
CREATE INDEX "digital_contracts_guest_signature_hash_idx" ON "digital_contracts"("guest_signature_hash");

-- CreateIndex
CREATE INDEX "digital_contracts_host_signature_hash_idx" ON "digital_contracts"("host_signature_hash");

-- CreateIndex
CREATE INDEX "ledger_entries_user_id_created_at_idx" ON "ledger_entries"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_booking_id_created_at_idx" ON "ledger_entries"("booking_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_booking_id_key" ON "disputes"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_case_ref_key" ON "disputes"("case_ref");

-- CreateIndex
CREATE INDEX "disputes_status_created_at_idx" ON "disputes"("status", "created_at");

-- CreateIndex
CREATE INDEX "disputes_initiator_id_idx" ON "disputes"("initiator_id");

-- CreateIndex
CREATE INDEX "disputes_resolved_by_id_idx" ON "disputes"("resolved_by_id");

-- CreateIndex
CREATE INDEX "disputes_case_ref_idx" ON "disputes"("case_ref");

-- CreateIndex
CREATE INDEX "disputes_police_report_number_idx" ON "disputes"("police_report_number");

-- CreateIndex
CREATE INDEX "disputes_official_police_report_number_idx" ON "disputes"("official_police_report_number");

-- CreateIndex
CREATE INDEX "disputes_evidence_seal_hash_idx" ON "disputes"("evidence_seal_hash");

-- CreateIndex
CREATE INDEX "disputes_evidence_bundle_hash_idx" ON "disputes"("evidence_bundle_hash");

-- CreateIndex
CREATE INDEX "booking_inquiries_property_id_created_at_idx" ON "booking_inquiries"("property_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_inquiries_sender_id_created_at_idx" ON "booking_inquiries"("sender_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_inquiries_receiver_id_created_at_idx" ON "booking_inquiries"("receiver_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_inquiries_is_flagged_created_at_idx" ON "booking_inquiries"("is_flagged", "created_at");

-- CreateIndex
CREATE INDEX "payout_requests_host_id_status_idx" ON "payout_requests"("host_id", "status");

-- CreateIndex
CREATE INDEX "payout_requests_status_created_at_idx" ON "payout_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "payout_requests_processed_by_id_idx" ON "payout_requests"("processed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_claims_booking_id_key" ON "deposit_claims"("booking_id");

-- CreateIndex
CREATE INDEX "deposit_claims_host_id_status_idx" ON "deposit_claims"("host_id", "status");

-- CreateIndex
CREATE INDEX "deposit_claims_guest_id_status_idx" ON "deposit_claims"("guest_id", "status");

-- CreateIndex
CREATE INDEX "deposit_claims_status_created_at_idx" ON "deposit_claims"("status", "created_at");

-- CreateIndex
CREATE INDEX "deposit_claims_resolved_by_id_idx" ON "deposit_claims"("resolved_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "csr_contributions_tax_certificate_reference_key" ON "csr_contributions"("tax_certificate_reference");

-- CreateIndex
CREATE INDEX "csr_contributions_partner_user_id_idx" ON "csr_contributions"("partner_user_id");

-- CreateIndex
CREATE INDEX "csr_contributions_booking_id_idx" ON "csr_contributions"("booking_id");

-- CreateIndex
CREATE INDEX "audit_logs_module_name_created_at_idx" ON "audit_logs"("module_name", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "promo_coupons_code_key" ON "promo_coupons"("code");

-- CreateIndex
CREATE INDEX "promo_coupons_code_is_active_idx" ON "promo_coupons"("code", "is_active");

-- AddForeignKey
ALTER TABLE "kyc_verifications" ADD CONSTRAINT "kyc_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_images" ADD CONSTRAINT "property_images_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_availabilities" ADD CONSTRAINT "property_availabilities_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_availabilities" ADD CONSTRAINT "property_availabilities_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_comments" ADD CONSTRAINT "property_comments_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "property_comments" ADD CONSTRAINT "property_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_contracts" ADD CONSTRAINT "digital_contracts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_initiator_id_fkey" FOREIGN KEY ("initiator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_inquiries" ADD CONSTRAINT "booking_inquiries_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_processed_by_id_fkey" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_claims" ADD CONSTRAINT "deposit_claims_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_claims" ADD CONSTRAINT "deposit_claims_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_claims" ADD CONSTRAINT "deposit_claims_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_claims" ADD CONSTRAINT "deposit_claims_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "csr_contributions" ADD CONSTRAINT "csr_contributions_partner_user_id_fkey" FOREIGN KEY ("partner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "csr_contributions" ADD CONSTRAINT "csr_contributions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

