-- CreateEnum
CREATE TYPE "debt_kind" AS ENUM ('payroll_loan', 'personal_loan', 'financing', 'credit_card', 'overdraft', 'other');

-- CreateTable
CREATE TABLE "debts" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "kind" "debt_kind" NOT NULL,
    "description" VARCHAR(140),
    "monthly_payment" BIGINT NOT NULL,
    "remaining_installments" INTEGER NOT NULL,
    "remaining_principal" BIGINT,
    "monthly_rate" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "debts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "debts_space_id_idx" ON "debts"("space_id");

-- AddForeignKey
ALTER TABLE "debts" ADD CONSTRAINT "debts_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regras que o Prisma não escreve (RNF-DAD-04): valores positivos e juros nunca negativos.
ALTER TABLE "debts" ADD CONSTRAINT "debts_monthly_payment_positive" CHECK ("monthly_payment" > 0);
ALTER TABLE "debts" ADD CONSTRAINT "debts_remaining_installments_positive" CHECK ("remaining_installments" >= 1);
ALTER TABLE "debts" ADD CONSTRAINT "debts_remaining_principal_not_negative" CHECK ("remaining_principal" IS NULL OR "remaining_principal" >= 0);
ALTER TABLE "debts" ADD CONSTRAINT "debts_monthly_rate_not_negative" CHECK ("monthly_rate" IS NULL OR "monthly_rate" >= 0);
