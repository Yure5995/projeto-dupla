-- Custo da IA por pessoa e limite diário por pessoa (M7-14, RNF-OPE-04). Só o id, o dia, o valor e quantos
-- pedidos: nada da conversa. Some com a conta (ON DELETE CASCADE).

-- CreateTable
CREATE TABLE "ai_user_spend_days" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "reserved_micros" BIGINT NOT NULL DEFAULT 0,
    "spent_micros" BIGINT NOT NULL DEFAULT 0,
    "requests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_user_spend_days_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_user_spend_days_not_negative" CHECK ("reserved_micros" >= 0 AND "spent_micros" >= 0 AND "requests" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_user_spend_days_user_id_day_key" ON "ai_user_spend_days"("user_id", "day");

-- CreateIndex
CREATE INDEX "ai_user_spend_days_day_idx" ON "ai_user_spend_days"("day");

-- AddForeignKey
ALTER TABLE "ai_user_spend_days" ADD CONSTRAINT "ai_user_spend_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
