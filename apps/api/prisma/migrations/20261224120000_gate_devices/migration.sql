-- Portaria, fase 2 (ADR 0026): agentes locais, leitores, eventos de acesso e cadastro facial
-- por link.

-- CreateEnum
CREATE TYPE "access_driver" AS ENUM ('intelbras', 'simulator');

-- CreateEnum
CREATE TYPE "access_event_result" AS ENUM ('granted', 'denied', 'info', 'error');

-- CreateEnum
CREATE TYPE "access_method" AS ENUM ('face', 'card', 'password', 'fingerprint', 'remote', 'button', 'qr', 'other');

-- CreateEnum
CREATE TYPE "enrollment_purpose" AS ENUM ('face');

-- AlterTable
ALTER TABLE "residents" ADD COLUMN     "device_code" TEXT,
ADD COLUMN     "face_file_id" UUID,
ADD COLUMN     "face_hash" TEXT,
ADD COLUMN     "face_updated_at" TIMESTAMPTZ(6);

-- Pessoas já cadastradas ganham o código dos leitores ("1" + 7 dígitos).
UPDATE "residents"
SET "device_code" = '1' || lpad((floor(random() * 10000000))::int::text, 7, '0')
WHERE "device_code" IS NULL;
ALTER TABLE "residents" ALTER COLUMN "device_code" SET NOT NULL;

-- CreateTable
CREATE TABLE "gate_agents" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "version" TEXT,
    "hostname" TEXT,
    "last_seen_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "gate_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_points" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "agent_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "driver" "access_driver" NOT NULL,
    "host" TEXT,
    "port" INTEGER NOT NULL DEFAULT 80,
    "username" TEXT,
    "password_sealed" TEXT,
    "door" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "access_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_events" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "access_point_id" UUID,
    "resident_id" UUID,
    "result" "access_event_result" NOT NULL,
    "method" "access_method" NOT NULL,
    "person_code" TEXT,
    "detail" TEXT,
    "snapshot_file_id" UUID,
    "opened_by" UUID,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gate_enrollment_links" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "resident_id" UUID,
    "purpose" "enrollment_purpose" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "sent_to" CITEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "pending_file_id" UUID,
    "consent_version" TEXT,
    "consent_ip" TEXT,
    "user_agent" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gate_enrollment_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gate_agents_token_hash_key" ON "gate_agents"("token_hash");

-- CreateIndex
CREATE INDEX "gate_agents_unit_id_idx" ON "gate_agents"("unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "gate_agents_id_company_id_key" ON "gate_agents"("id", "company_id");

-- CreateIndex
CREATE INDEX "access_points_unit_id_idx" ON "access_points"("unit_id");

-- CreateIndex
CREATE INDEX "access_points_agent_id_idx" ON "access_points"("agent_id");

-- CreateIndex
CREATE UNIQUE INDEX "access_points_id_company_id_key" ON "access_points"("id", "company_id");

-- CreateIndex
CREATE INDEX "access_events_unit_id_occurred_at_idx" ON "access_events"("unit_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "access_events_resident_id_occurred_at_idx" ON "access_events"("resident_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "access_events_access_point_id_idx" ON "access_events"("access_point_id");

-- CreateIndex
CREATE UNIQUE INDEX "gate_enrollment_links_token_hash_key" ON "gate_enrollment_links"("token_hash");

-- CreateIndex
CREATE INDEX "gate_enrollment_links_resident_id_idx" ON "gate_enrollment_links"("resident_id");

-- CreateIndex
CREATE INDEX "gate_enrollment_links_unit_id_idx" ON "gate_enrollment_links"("unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "residents_unit_id_device_code_key" ON "residents"("unit_id", "device_code");

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_face_file_id_company_id_fkey" FOREIGN KEY ("face_file_id", "company_id") REFERENCES "files"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_agents" ADD CONSTRAINT "gate_agents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_agents" ADD CONSTRAINT "gate_agents_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_points" ADD CONSTRAINT "access_points_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_points" ADD CONSTRAINT "access_points_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_points" ADD CONSTRAINT "access_points_agent_id_company_id_fkey" FOREIGN KEY ("agent_id", "company_id") REFERENCES "gate_agents"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_access_point_id_fkey" FOREIGN KEY ("access_point_id") REFERENCES "access_points"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_resident_id_company_id_fkey" FOREIGN KEY ("resident_id", "company_id") REFERENCES "residents"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_snapshot_file_id_company_id_fkey" FOREIGN KEY ("snapshot_file_id", "company_id") REFERENCES "files"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_events" ADD CONSTRAINT "access_events_opened_by_fkey" FOREIGN KEY ("opened_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_enrollment_links" ADD CONSTRAINT "gate_enrollment_links_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_enrollment_links" ADD CONSTRAINT "gate_enrollment_links_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_enrollment_links" ADD CONSTRAINT "gate_enrollment_links_resident_id_company_id_fkey" FOREIGN KEY ("resident_id", "company_id") REFERENCES "residents"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

