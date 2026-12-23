-- Passe de uso único para terminar o cadastro em até 24 horas (M7-28, RNF-ACE-05). Só hashes.

-- CreateTable
CREATE TABLE "signup_passes" (
    "id" UUID NOT NULL,
    "email_hash" BYTEA NOT NULL,
    "pass_hash" BYTEA NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signup_passes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "signup_passes_email_hash_key" ON "signup_passes"("email_hash");

-- CreateIndex
CREATE UNIQUE INDEX "signup_passes_pass_hash_key" ON "signup_passes"("pass_hash");

-- CreateIndex
CREATE INDEX "signup_passes_expires_at_idx" ON "signup_passes"("expires_at");
