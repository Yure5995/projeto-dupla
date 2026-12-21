-- Lembrete de aporte da meta (M6-06, RF-LEM-02 e 03). O que já foi lembrado em cada mês, para não mandar
-- duas vezes, e o último envio que falhou de cada lembrete da pessoa, para aparecer nas preferências.
-- Não mexe em `bill_reminders` nem em `reminder_preferences`.

-- CreateTable
CREATE TABLE "goal_reminders" (
    "id" UUID NOT NULL,
    "goal_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "user_id" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminder_failures" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "reminder_kind" NOT NULL,
    "failed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reminder_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goal_reminders_user_id_idx" ON "goal_reminders"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "goal_reminders_goal_id_month_user_id_key" ON "goal_reminders"("goal_id", "month", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_failures_user_id_kind_key" ON "reminder_failures"("user_id", "kind");

-- AddForeignKey
ALTER TABLE "goal_reminders" ADD CONSTRAINT "goal_reminders_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal_reminders" ADD CONSTRAINT "goal_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_failures" ADD CONSTRAINT "reminder_failures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regra que o Prisma não escreve: mês no formato AAAA-MM.
ALTER TABLE "goal_reminders" ADD CONSTRAINT "goal_reminders_month_format" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
