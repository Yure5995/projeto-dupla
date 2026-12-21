-- Preferências de lembrete (M6-05, RF-LEM-03): ligado ou desligado, canal e horário de cada lembrete, por pessoa.
-- O lembrete de conta (M3-14) passa a lembrar cada pessoa no horário dela, então o registro do que já foi
-- lembrado ganha a pessoa: cada linha antiga vira uma linha por pessoa do espaço, para ninguém receber de novo.

-- CreateEnum
CREATE TYPE "reminder_kind" AS ENUM ('bill', 'goal_contribution');

-- CreateEnum
CREATE TYPE "reminder_channel" AS ENUM ('email');

-- CreateTable
CREATE TABLE "reminder_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "reminder_kind" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "channel" "reminder_channel" NOT NULL,
    "hour" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "reminder_preferences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminder_preferences_hour_check" CHECK ("hour" BETWEEN 0 AND 23)
);

-- CreateIndex
CREATE UNIQUE INDEX "reminder_preferences_user_id_kind_key" ON "reminder_preferences"("user_id", "kind");

-- AddForeignKey
ALTER TABLE "reminder_preferences" ADD CONSTRAINT "reminder_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- bill_reminders: uma linha por lançamento, vencimento e pessoa.
ALTER TABLE "bill_reminders" ADD COLUMN "user_id" UUID;

-- DropIndex (antes de copiar as linhas: a cópia repete lançamento e vencimento com outra pessoa)
DROP INDEX "bill_reminders_entry_id_due_on_key";

INSERT INTO "bill_reminders" ("id", "entry_id", "due_on", "user_id", "sent_at")
SELECT gen_random_uuid(), br."entry_id", br."due_on", sm."user_id", br."sent_at"
FROM "bill_reminders" br
JOIN "entries" e ON e."id" = br."entry_id"
JOIN "space_members" sm ON sm."space_id" = e."space_id"
WHERE br."user_id" IS NULL;

DELETE FROM "bill_reminders" WHERE "user_id" IS NULL;

ALTER TABLE "bill_reminders" ALTER COLUMN "user_id" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "bill_reminders_entry_id_due_on_user_id_key" ON "bill_reminders"("entry_id", "due_on", "user_id");

-- CreateIndex
CREATE INDEX "bill_reminders_user_id_idx" ON "bill_reminders"("user_id");

-- AddForeignKey
ALTER TABLE "bill_reminders" ADD CONSTRAINT "bill_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
