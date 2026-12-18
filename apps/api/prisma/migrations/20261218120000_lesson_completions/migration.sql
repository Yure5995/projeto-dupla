-- Lição concluída (M6-04, RF-EDU-03): uma linha por pessoa e lição.

-- CreateEnum
CREATE TYPE "lesson_key" AS ENUM ('interest', 'consortium', 'bid', 'financing', 'down_payment');

-- CreateTable
CREATE TABLE "lesson_completions" (
    "user_id" UUID NOT NULL,
    "lesson" "lesson_key" NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_completions_pkey" PRIMARY KEY ("user_id","lesson")
);

-- AddForeignKey
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
