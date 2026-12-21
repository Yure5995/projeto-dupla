-- CreateEnum
CREATE TYPE "partner_data_item" AS ENUM ('name', 'contact', 'goal_value', 'income', 'debts');

-- CreateEnum
CREATE TYPE "lead_status" AS ENUM ('sending', 'failed', 'sent', 'in_conversation', 'contracted', 'gave_up');

-- AlterTable
ALTER TABLE "partners" ADD COLUMN     "contact_email" VARCHAR(254);

-- CreateTable
CREATE TABLE "partner_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "items" "partner_data_item"[],
    "text_version" VARCHAR(32) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "partner_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_leads" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "consent_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "path" "purchase_path" NOT NULL,
    "status" "lead_status" NOT NULL DEFAULT 'sending',
    "payload_ciphertext" BYTEA NOT NULL,
    "attempted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partner_leads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partner_consents_user_id_partner_id_idx" ON "partner_consents"("user_id", "partner_id");

-- CreateIndex
CREATE INDEX "partner_leads_user_id_created_at_idx" ON "partner_leads"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "partner_consents" ADD CONSTRAINT "partner_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_consents" ADD CONSTRAINT "partner_consents_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_consent_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "partner_consents"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Regras que o Prisma não escreve.
-- Um pedido aberto por pessoa e parceiro: repetir o envio não duplica o lead (RF-PAR-03).
CREATE UNIQUE INDEX "partner_leads_one_open_key" ON "partner_leads"("user_id", "partner_id") WHERE "closed_at" IS NULL;

-- O estado não diz que foi enviado sem o e-mail ter saído.
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_sent_at" CHECK (("status" IN ('sending', 'failed')) = ("sent_at" IS NULL));

-- Contratado e desistiu encerram o pedido.
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_closed_at" CHECK ("status" NOT IN ('contracted', 'gave_up') OR "closed_at" IS NOT NULL);

-- "Juntar" não tem parceiro.
ALTER TABLE "partner_leads" ADD CONSTRAINT "partner_leads_path" CHECK ("path" <> 'savings');
