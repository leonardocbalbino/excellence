-- Portaria, fase 3 (ADR 0027): câmeras do DVR pelo servidor de vídeo (MediaMTX).

-- CreateEnum
CREATE TYPE "camera_mode" AS ENUM ('push', 'pull');

-- CreateEnum
CREATE TYPE "rtsp_transport" AS ENUM ('tcp', 'udp', 'automatic');

-- CreateTable
CREATE TABLE "cameras" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "camera_mode" NOT NULL,
    "source_url_sealed" TEXT,
    "rtsp_transport" "rtsp_transport" NOT NULL DEFAULT 'tcp',
    "on_demand" BOOLEAN NOT NULL DEFAULT true,
    "stream_key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cameras_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cameras_unit_id_position_idx" ON "cameras"("unit_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "cameras_id_company_id_key" ON "cameras"("id", "company_id");

-- AddForeignKey
ALTER TABLE "cameras" ADD CONSTRAINT "cameras_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cameras" ADD CONSTRAINT "cameras_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

