-- Portaria, fase 1 (ADR 0025): funções por condomínio, unidades residenciais e moradores,
-- escopo "posto onde trabalha" e a chave do modelo de origem dos perfis.

-- CreateEnum
CREATE TYPE "gate_feature" AS ENUM ('cameras', 'face', 'vehicle_tags', 'visitors', 'resident_app');

-- CreateEnum
CREATE TYPE "resident_kind" AS ENUM ('owner', 'tenant', 'dependent', 'provider', 'staff');

-- AlterEnum
ALTER TYPE "scope_type" ADD VALUE 'own_unit';

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "template_key" TEXT;

-- CreateTable
CREATE TABLE "unit_gate_features" (
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "feature" "gate_feature" NOT NULL,
    "enabled_by" UUID,
    "enabled_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_gate_features_pkey" PRIMARY KEY ("unit_id","feature")
);

-- CreateTable
CREATE TABLE "residences" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "block" TEXT,
    "number" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "residences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "residents" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "residence_id" UUID,
    "name" TEXT NOT NULL,
    "kind" "resident_kind" NOT NULL,
    "document" TEXT,
    "phone" TEXT,
    "email" CITEXT,
    "birth_date" DATE,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "residents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unit_gate_features_company_id_idx" ON "unit_gate_features"("company_id");

-- CreateIndex
CREATE INDEX "residences_unit_id_idx" ON "residences"("unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "residences_id_company_id_key" ON "residences"("id", "company_id");

-- CreateIndex
CREATE INDEX "residents_unit_id_name_idx" ON "residents"("unit_id", "name");

-- CreateIndex
CREATE INDEX "residents_residence_id_idx" ON "residents"("residence_id");

-- CreateIndex
CREATE UNIQUE INDEX "residents_id_company_id_key" ON "residents"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_company_id_template_key_key" ON "roles"("company_id", "template_key");

-- AddForeignKey
ALTER TABLE "unit_gate_features" ADD CONSTRAINT "unit_gate_features_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unit_gate_features" ADD CONSTRAINT "unit_gate_features_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residences" ADD CONSTRAINT "residences_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residences" ADD CONSTRAINT "residences_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_unit_id_company_id_fkey" FOREIGN KEY ("unit_id", "company_id") REFERENCES "units"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_residence_id_company_id_fkey" FOREIGN KEY ("residence_id", "company_id") REFERENCES "residences"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Unidade única por posto: sem diferenciar maiúsculas e com bloco vazio igual a sem bloco.
CREATE UNIQUE INDEX "residences_unit_key" ON "residences" ("unit_id", lower(coalesce("block", '')), lower("number"));

-- Perfis-modelo que já existem nas empresas (o nome pode ter sido mudado depois; casa pelo nome original).
UPDATE "roles" SET "template_key" = CASE "name"
    WHEN 'Administrador' THEN 'admin'
    WHEN 'RH' THEN 'hr'
    WHEN 'Gestor' THEN 'manager'
    WHEN 'Funcionário' THEN 'employee'
  END
WHERE "is_system" AND "name" IN ('Administrador', 'RH', 'Gestor', 'Funcionário');
