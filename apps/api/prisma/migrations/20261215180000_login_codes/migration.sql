-- CreateTable
CREATE TABLE "login_codes" (
    "id" UUID NOT NULL,
    "email_hash" BYTEA NOT NULL,
    "ip_hash" BYTEA NOT NULL,
    "code_hash" BYTEA NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "login_codes_email_hash_created_at_idx" ON "login_codes"("email_hash", "created_at");

-- CreateIndex
CREATE INDEX "login_codes_ip_hash_created_at_idx" ON "login_codes"("ip_hash", "created_at");

-- CreateIndex
CREATE INDEX "login_codes_created_at_idx" ON "login_codes"("created_at");
