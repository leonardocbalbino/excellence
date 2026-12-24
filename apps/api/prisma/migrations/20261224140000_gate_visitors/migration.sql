-- CreateEnum
CREATE TYPE "visitor_kind" AS ENUM ('guest', 'service', 'delivery');

-- AlterTable
ALTER TABLE "access_events" ADD COLUMN     "visitor_id" UUID;

-- AlterTable
ALTER TABLE "gate_enrollment_links" ADD COLUMN     "visitor_id" UUID;

-- CreateTable
CREATE TABLE "visitors" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "residence_id" UUID,
    "name" TEXT NOT NULL,
    "kind" "visitor_kind" NOT NULL,
    "document" TEXT,
    "phone" TEXT,
    "email" CITEXT,
    "notes" TEXT,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_until" TIMESTAMPTZ(6) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "device_code" TEXT NOT NULL,
    "face_file_id" UUID,
    "face_hash" TEXT,
    "face_updated_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "visitors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visitors_unit_id_valid_until_idx" ON "visitors"("unit_id", "valid_until");

-- CreateIndex
CREATE INDEX "visitors_residence_id_idx" ON "visitors"("residence_id");

-- CreateIndex
CREATE UNIQUE INDEX "visitors_unit_id_device_code_key" ON "visitors"("unit_id", "device_code");

-- CreateIndex
CREATE UNIQUE INDEX "visitors_id_company_id_key" ON "visitors"("id", "company_id");

-- CreateIndex
CREATE INDEX "access_events_visitor_id_occurred_at_idx" ON "access_events"("visitor_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "gate_enrollment_links_visitor_id_idx" ON "gate_enrollment_links"("visitor_id");

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_visitor_id_company_id_fkey" FOREIGN KEY ("visitor_id", "company_id") REFERENCES "visitors"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_enrollment_links" ADD CONSTRAINT "gate_enrollment_links_visitor_id_company_id_fkey" FOREIGN KEY ("visitor_id", "company_id") REFERENCES "visitors"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_residence_id_company_id_fkey" FOREIGN KEY ("residence_id", "company_id") REFERENCES "residences"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_face_file_id_company_id_fkey" FOREIGN KEY ("face_file_id", "company_id") REFERENCES "files"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

