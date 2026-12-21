-- Teto de gasto com a IA (M5-02, RNF-SEG-26): uma linha por dia, sem nada da pessoa.

-- CreateTable
CREATE TABLE "ai_spend_days" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "reserved_micros" BIGINT NOT NULL DEFAULT 0,
    "spent_micros" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "ai_spend_days_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_spend_days_not_negative" CHECK ("reserved_micros" >= 0 AND "spent_micros" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_spend_days_day_key" ON "ai_spend_days"("day");
