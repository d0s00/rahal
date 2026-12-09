-- DropIndex
DROP INDEX "bookings_status_host_approval_expires_at_idx";

-- DropIndex
DROP INDEX "csr_contributions_booking_id_idx";

-- DropIndex
DROP INDEX "disputes_case_ref_idx";

-- DropIndex
DROP INDEX "promo_coupons_code_is_active_idx";

-- DropIndex
DROP INDEX "properties_host_id_idx";

-- CreateIndex
CREATE INDEX "audit_logs_target_id_action_idx" ON "audit_logs"("target_id", "action");

-- CreateIndex
CREATE INDEX "audit_logs_target_id_created_at_idx" ON "audit_logs"("target_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_inquiries_property_id_sender_id_receiver_id_created_idx" ON "booking_inquiries"("property_id", "sender_id", "receiver_id", "created_at");

-- CreateIndex
CREATE INDEX "booking_inquiries_sender_id_is_flagged_created_at_idx" ON "booking_inquiries"("sender_id", "is_flagged", "created_at");

-- CreateIndex
CREATE INDEX "bookings_property_id_status_check_out_date_check_in_date_idx" ON "bookings"("property_id", "status", "check_out_date", "check_in_date");

-- CreateIndex
CREATE INDEX "bookings_property_id_guest_id_status_check_in_date_check_ou_idx" ON "bookings"("property_id", "guest_id", "status", "check_in_date", "check_out_date");

-- CreateIndex
CREATE INDEX "bookings_guest_id_created_at_idx" ON "bookings"("guest_id", "created_at");

-- CreateIndex
CREATE INDEX "bookings_status_check_out_date_idx" ON "bookings"("status", "check_out_date");

-- CreateIndex
CREATE INDEX "bookings_status_host_approval_expires_at_check_in_date_idx" ON "bookings"("status", "host_approval_expires_at", "check_in_date");

-- CreateIndex
CREATE INDEX "contract_templates_status_version_number_idx" ON "contract_templates"("status", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "csr_contributions_booking_id_key" ON "csr_contributions"("booking_id");

-- CreateIndex
CREATE INDEX "csr_contributions_booking_id_created_at_idx" ON "csr_contributions"("booking_id", "created_at");

-- CreateIndex
CREATE INDEX "digital_contracts_signed_at_idx" ON "digital_contracts"("signed_at");

-- CreateIndex
CREATE INDEX "payout_requests_host_id_created_at_idx" ON "payout_requests"("host_id", "created_at");

-- CreateIndex
CREATE INDEX "promo_coupons_is_active_created_at_idx" ON "promo_coupons"("is_active", "created_at");

-- CreateIndex
CREATE INDEX "properties_host_id_created_at_idx" ON "properties"("host_id", "created_at");

-- CreateIndex
CREATE INDEX "properties_is_active_is_approved_moderation_status_created__idx" ON "properties"("is_active", "is_approved", "moderation_status", "created_at");

-- CreateIndex
CREATE INDEX "properties_created_at_idx" ON "properties"("created_at");

-- CreateIndex
CREATE INDEX "users_created_at_idx" ON "users"("created_at");

