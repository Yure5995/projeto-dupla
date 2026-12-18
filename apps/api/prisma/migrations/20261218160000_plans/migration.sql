-- CreateEnum
CREATE TYPE "purchase_path" AS ENUM ('savings', 'consortium', 'consortium_bid', 'financing_price', 'financing_sac');

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "path" "purchase_path" NOT NULL,
    "partner_id" UUID,
    "inputs" JSONB NOT NULL,
    "snapshot" JSONB NOT NULL,
    "motor_version" VARCHAR(20) NOT NULL,
    "chosen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replaced_at" TIMESTAMPTZ(3),

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "plans_goal_id_replaced_at_idx" ON "plans"("goal_id", "replaced_at");

-- AddForeignKey
ALTER TABLE "plans" ADD CONSTRAINT "plans_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Regra que o Prisma não escreve: só "juntar" fica sem parceiro.
ALTER TABLE "plans" ADD CONSTRAINT "plans_partner_by_path" CHECK (("path" = 'savings') = ("partner_id" IS NULL));
