-- Interesse no Premium (M6-11, RF-PRE-01): uma linha por pessoa e mês.

-- CreateTable
CREATE TABLE "premium_interests" (
    "user_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "premium_interests_pkey" PRIMARY KEY ("user_id","month")
);

-- AddForeignKey
ALTER TABLE "premium_interests" ADD CONSTRAINT "premium_interests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
