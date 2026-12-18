-- CreateEnum
CREATE TYPE "goal_kind" AS ENUM ('car', 'motorcycle', 'property');

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "kind" "goal_kind" NOT NULL,
    "target" BIGINT NOT NULL,
    "initial" BIGINT NOT NULL DEFAULT 0,
    "desired_month" CHAR(7) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goal_contributions" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "goals_space_id_key" ON "goals"("space_id");

-- CreateIndex
CREATE INDEX "goal_contributions_goal_id_date_idx" ON "goal_contributions"("goal_id", "date");

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Regras que o Prisma não escreve: valores positivos e prazo no formato AAAA-MM.
ALTER TABLE "goals" ADD CONSTRAINT "goals_target_positive" CHECK ("target" > 0);
ALTER TABLE "goals" ADD CONSTRAINT "goals_initial_not_negative" CHECK ("initial" >= 0);
ALTER TABLE "goals" ADD CONSTRAINT "goals_desired_month_format" CHECK ("desired_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_amount_positive" CHECK ("amount" > 0);
