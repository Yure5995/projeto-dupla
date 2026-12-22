-- Marcos das métricas (M7-05, RNF-OPE-05): uma linha por pessoa e marco, só para o evento contar uma vez.

-- CreateTable
CREATE TABLE "activity_marks" (
    "user_id" UUID NOT NULL,
    "mark" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_marks_pkey" PRIMARY KEY ("user_id","mark")
);

-- AddForeignKey
ALTER TABLE "activity_marks" ADD CONSTRAINT "activity_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
