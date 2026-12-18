-- Parceiros com taxas e comissão por tipo de bem (M4-11, RF-PAR-04). Carregados por script, sem tela.

-- CreateEnum
CREATE TYPE "partner_kind" AS ENUM ('consortium', 'financing');

-- CreateEnum
CREATE TYPE "asset_kind" AS ENUM ('car', 'motorcycle', 'real_estate');

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "kind" "partner_kind" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "fictitious" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_terms" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "asset_kind" "asset_kind" NOT NULL,
    "valid_from" DATE NOT NULL,
    "max_months" INTEGER NOT NULL,
    "commission_rate" INTEGER NOT NULL,
    "admin_fee_rate" INTEGER,
    "reserve_fund_rate" INTEGER,
    "monthly_rate" INTEGER,
    "upfront_fees" BIGINT,
    "monthly_fees" BIGINT,
    "iof_rate" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "partner_terms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_key_key" ON "partners"("key");

-- CreateIndex
CREATE UNIQUE INDEX "partner_terms_partner_id_asset_kind_valid_from_key" ON "partner_terms"("partner_id", "asset_kind", "valid_from");

-- AddForeignKey
ALTER TABLE "partner_terms" ADD CONSTRAINT "partner_terms_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cada linha é de consórcio ou de financiamento, com todos os campos do seu grupo e nenhum do outro.
ALTER TABLE "partner_terms" ADD CONSTRAINT "partner_terms_one_kind" CHECK (
    (num_nonnulls("admin_fee_rate", "reserve_fund_rate") = 2 AND num_nonnulls("monthly_rate", "upfront_fees", "monthly_fees", "iof_rate") = 0)
    OR (num_nonnulls("admin_fee_rate", "reserve_fund_rate") = 0 AND num_nonnulls("monthly_rate", "upfront_fees", "monthly_fees", "iof_rate") = 4)
);

-- Taxas de 0% a 100% em pontos-base, valores nunca negativos. Campo nulo passa.
ALTER TABLE "partner_terms" ADD CONSTRAINT "partner_terms_ranges" CHECK (
    "max_months" BETWEEN 1 AND 600
    AND "commission_rate" BETWEEN 0 AND 10000
    AND "admin_fee_rate" BETWEEN 0 AND 10000
    AND "reserve_fund_rate" BETWEEN 0 AND 10000
    AND "monthly_rate" BETWEEN 0 AND 10000
    AND "iof_rate" BETWEEN 0 AND 10000
    AND "upfront_fees" >= 0
    AND "monthly_fees" >= 0
);
