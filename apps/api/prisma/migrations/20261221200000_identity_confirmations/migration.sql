-- Direitos do titular (M7-11): confirmação de identidade para exportar os dados e apagar a conta.
-- CreateEnum
CREATE TYPE "identity_purpose" AS ENUM ('data_export', 'account_deletion');

-- CreateTable
CREATE TABLE "identity_confirmations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "identity_purpose" NOT NULL,
    "code_hash" BYTEA NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "code_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "effective_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "identity_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "identity_confirmations_user_id_purpose_created_at_idx" ON "identity_confirmations"("user_id", "purpose", "created_at");

-- CreateIndex
CREATE INDEX "identity_confirmations_effective_at_idx" ON "identity_confirmations"("effective_at");

-- AddForeignKey
ALTER TABLE "identity_confirmations" ADD CONSTRAINT "identity_confirmations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

