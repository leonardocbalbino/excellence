-- AlterTable
ALTER TABLE "access_events" ADD COLUMN     "vehicle_id" UUID;

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "residence_id" UUID,
    "resident_id" UUID,
    "plate" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "color" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "device_code" TEXT NOT NULL,
    "tag" TEXT,
    "tag_activated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicles_residence_id_idx" ON "vehicles"("residence_id");

-- CreateIndex
CREATE INDEX "vehicles_resident_id_idx" ON "vehicles"("resident_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_unit_id_plate_key" ON "vehicles"("unit_id", "plate");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_unit_id_tag_key" ON "vehicles"("unit_id", "tag");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_unit_id_device_code_key" ON "vehicles"("unit_id", "device_code");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_id_company_id_key" ON "vehicles"("id", "company_id");

-- CreateIndex
CREATE INDEX "access_events_vehicle_id_occurred_at_idx" ON "access_events"("vehicle_id", "occurred_at" DESC);

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_vehicle_id_company_id_fkey" FOREIGN KEY ("vehicle_id", "company_id") REFERENCES "vehicles"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_residence_id_company_id_fkey" FOREIGN KEY ("residence_id", "company_id") REFERENCES "residences"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_resident_id_company_id_fkey" FOREIGN KEY ("resident_id", "company_id") REFERENCES "residents"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

