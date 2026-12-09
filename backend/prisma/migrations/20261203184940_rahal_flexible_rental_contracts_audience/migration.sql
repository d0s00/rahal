-- CreateEnum
CREATE TYPE "RentalMode" AS ENUM ('WHOLE_APARTMENT', 'MULTI_ROOM', 'SINGLE_ROOM');

-- CreateEnum
CREATE TYPE "TargetAudience" AS ENUM ('FEMALES_ONLY', 'MALES_ONLY', 'FAMILIES_ONLY', 'ALL');

-- CreateEnum
CREATE TYPE "ContractTemplateStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'ACTIVE', 'ARCHIVED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "accepted_legal_liability" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "contract_version_id" UUID,
ADD COLUMN     "legal_terms_snapshot" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "liability_accepted_at" TIMESTAMPTZ,
ADD COLUMN     "occupant_relation" VARCHAR(80) DEFAULT 'لنفسي',
ADD COLUMN     "owner_rules_snapshot" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "rooms_booked" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "digital_contracts" ADD COLUMN     "booking_end_date" DATE,
ADD COLUMN     "booking_start_date" DATE,
ADD COLUMN     "contract_version_id" UUID,
ADD COLUMN     "legal_terms_snapshot" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "owner_rules_snapshot" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "properties" ADD COLUMN     "available_rooms" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "custom_owner_rules" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "rental_mode" "RentalMode" NOT NULL DEFAULT 'WHOLE_APARTMENT',
ADD COLUMN     "room_details_json" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "target_audience" "TargetAudience" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "total_rooms" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "contract_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version_number" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "law_reference_ar" TEXT NOT NULL DEFAULT 'قانون رقم ٤ لسنة ١٩٩٦ وقانون التوقيع الإلكتروني رقم ١٥ لسنة ٢٠٠٤',
    "preamble_ar" TEXT,
    "content" JSONB NOT NULL DEFAULT '[]',
    "effective_from" TIMESTAMPTZ NOT NULL,
    "effective_to" TIMESTAMPTZ,
    "status" "ContractTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_admin_id" UUID,
    "published_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "contract_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contract_templates_version_number_key" ON "contract_templates"("version_number");

-- CreateIndex
CREATE INDEX "contract_templates_status_effective_from_idx" ON "contract_templates"("status", "effective_from");

-- CreateIndex
CREATE INDEX "bookings_contract_version_id_idx" ON "bookings"("contract_version_id");

-- CreateIndex
CREATE INDEX "digital_contracts_contract_version_id_idx" ON "digital_contracts"("contract_version_id");

-- CreateIndex
CREATE INDEX "properties_target_audience_rental_mode_available_rooms_is_a_idx" ON "properties"("target_audience", "rental_mode", "available_rooms", "is_active", "is_approved");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_contract_version_id_fkey" FOREIGN KEY ("contract_version_id") REFERENCES "contract_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_contracts" ADD CONSTRAINT "digital_contracts_contract_version_id_fkey" FOREIGN KEY ("contract_version_id") REFERENCES "contract_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_templates" ADD CONSTRAINT "contract_templates_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
