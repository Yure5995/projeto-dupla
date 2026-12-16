-- Importação de extrato (M3-16, RF-LAN-03, RF-LAN-05): a prévia do extrato e as linhas que já viraram lançamento.

-- CreateEnum
CREATE TYPE "import_format" AS ENUM ('ofx', 'csv');

-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('preview', 'confirmed');

-- CreateTable
CREATE TABLE "statement_imports" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "format" "import_format" NOT NULL,
    "status" "import_status" NOT NULL DEFAULT 'preview',
    "file_hash" CHAR(64) NOT NULL,
    "lines" JSONB NOT NULL,
    "skipped" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "statement_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imported_items" (
    "id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "entry_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imported_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "statement_imports_space_id_created_at_idx" ON "statement_imports"("space_id", "created_at");

-- CreateIndex
CREATE INDEX "statement_imports_account_id_idx" ON "statement_imports"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "imported_items_entry_id_key" ON "imported_items"("entry_id");

-- CreateIndex
CREATE INDEX "imported_items_import_id_idx" ON "imported_items"("import_id");

-- CreateIndex
CREATE UNIQUE INDEX "imported_items_account_id_fingerprint_key" ON "imported_items"("account_id", "fingerprint");

-- AddForeignKey
ALTER TABLE "statement_imports" ADD CONSTRAINT "statement_imports_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statement_imports" ADD CONSTRAINT "statement_imports_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_items" ADD CONSTRAINT "imported_items_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "statement_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_items" ADD CONSTRAINT "imported_items_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_items" ADD CONSTRAINT "imported_items_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Os códigos são SHA-256 em hexadecimal minúsculo.
ALTER TABLE "statement_imports" ADD CONSTRAINT "statement_imports_file_hash_hex" CHECK ("file_hash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "imported_items" ADD CONSTRAINT "imported_items_fingerprint_hex" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$');
