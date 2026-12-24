-- AlterEnum
ALTER TYPE "scope_type" ADD VALUE 'own_residence';

-- AlterTable
ALTER TABLE "residents" ADD COLUMN     "user_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "residents_user_id_company_id_key" ON "residents"("user_id", "company_id");

-- AddForeignKey
ALTER TABLE "residents" ADD CONSTRAINT "residents_user_id_company_id_fkey" FOREIGN KEY ("user_id", "company_id") REFERENCES "users"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

