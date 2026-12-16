-- CreateEnum
CREATE TYPE "space_role" AS ENUM ('owner', 'member');

-- CreateEnum
CREATE TYPE "account_kind" AS ENUM ('checking', 'savings', 'cash', 'digital_wallet', 'credit_card', 'investment', 'asset');

-- CreateEnum
CREATE TYPE "invoice_status" AS ENUM ('open', 'closed', 'paid');

-- CreateEnum
CREATE TYPE "category_kind" AS ENUM ('expense', 'income');

-- CreateEnum
CREATE TYPE "entry_kind" AS ENUM ('opening', 'income', 'expense', 'transfer', 'adjustment');

-- CreateEnum
CREATE TYPE "recurrence_frequency" AS ENUM ('weekly', 'monthly', 'yearly');

-- CreateEnum
CREATE TYPE "audit_action" AS ENUM ('create', 'update', 'delete', 'restore');

-- CreateTable
CREATE TABLE "spaces" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "spaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "space_members" (
    "space_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "space_role" NOT NULL DEFAULT 'owner',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "space_members_pkey" PRIMARY KEY ("space_id","user_id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "kind" "account_kind" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_settings" (
    "account_id" UUID NOT NULL,
    "credit_limit" BIGINT NOT NULL,
    "closing_day" INTEGER NOT NULL,
    "due_day" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "card_settings_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "card_account_id" UUID NOT NULL,
    "reference_month" CHAR(7) NOT NULL,
    "opens_on" DATE NOT NULL,
    "closes_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "parent_id" UUID,
    "kind" "category_kind" NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "system_key" VARCHAR(40),
    "icon" VARCHAR(40),
    "color" VARCHAR(16),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "hidden_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "kind" "entry_kind" NOT NULL,
    "date" DATE NOT NULL,
    "description" VARCHAR(140),
    "notes_ciphertext" BYTEA,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "due_on" DATE,
    "recurrence_id" UUID,
    "occurrence_date" DATE,
    "installment_purchase_id" UUID,
    "installment_number" INTEGER,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movements" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "cash_date" DATE NOT NULL,
    "invoice_id" UUID,

    CONSTRAINT "movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_categories" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "entry_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "installment_purchases" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "card_account_id" UUID NOT NULL,
    "purchase_date" DATE NOT NULL,
    "total_amount" BIGINT NOT NULL,
    "installment_count" INTEGER NOT NULL,
    "description" VARCHAR(140),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "installment_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurrences" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "kind" "entry_kind" NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID,
    "amount" BIGINT NOT NULL,
    "description" VARCHAR(140),
    "is_subscription" BOOLEAN NOT NULL DEFAULT false,
    "frequency" "recurrence_frequency" NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "count" INTEGER,
    "day_of_month" INTEGER,
    "generated_until" DATE,
    "paused_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "recurrences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "method" VARCHAR(8) NOT NULL,
    "path" VARCHAR(256) NOT NULL,
    "request_hash" BYTEA NOT NULL,
    "status_code" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "entity_type" VARCHAR(32) NOT NULL,
    "entity_id" UUID NOT NULL,
    "action" "audit_action" NOT NULL,
    "changes" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "space_members_user_id_idx" ON "space_members"("user_id");

-- CreateIndex
CREATE INDEX "accounts_space_id_archived_at_idx" ON "accounts"("space_id", "archived_at");

-- CreateIndex
CREATE INDEX "invoices_card_account_id_due_on_idx" ON "invoices"("card_account_id", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_card_account_id_reference_month_key" ON "invoices"("card_account_id", "reference_month");

-- CreateIndex
CREATE INDEX "categories_space_id_kind_idx" ON "categories"("space_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "categories_space_id_system_key_key" ON "categories"("space_id", "system_key");

-- CreateIndex
CREATE INDEX "entries_space_id_date_idx" ON "entries"("space_id", "date");

-- CreateIndex
CREATE INDEX "entries_space_id_deleted_at_idx" ON "entries"("space_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "entries_recurrence_id_occurrence_date_key" ON "entries"("recurrence_id", "occurrence_date");

-- CreateIndex
CREATE UNIQUE INDEX "entries_installment_purchase_id_installment_number_key" ON "entries"("installment_purchase_id", "installment_number");

-- CreateIndex
CREATE INDEX "movements_entry_id_idx" ON "movements"("entry_id");

-- CreateIndex
CREATE INDEX "movements_account_id_cash_date_idx" ON "movements"("account_id", "cash_date");

-- CreateIndex
CREATE INDEX "movements_invoice_id_idx" ON "movements"("invoice_id");

-- CreateIndex
CREATE INDEX "entry_categories_entry_id_idx" ON "entry_categories"("entry_id");

-- CreateIndex
CREATE INDEX "entry_categories_category_id_idx" ON "entry_categories"("category_id");

-- CreateIndex
CREATE INDEX "installment_purchases_space_id_idx" ON "installment_purchases"("space_id");

-- CreateIndex
CREATE INDEX "installment_purchases_card_account_id_idx" ON "installment_purchases"("card_account_id");

-- CreateIndex
CREATE INDEX "recurrences_space_id_idx" ON "recurrences"("space_id");

-- CreateIndex
CREATE INDEX "recurrences_generated_until_idx" ON "recurrences"("generated_until");

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_user_id_key_key" ON "idempotency_keys"("user_id", "key");

-- CreateIndex
CREATE INDEX "audit_logs_space_id_entity_type_entity_id_created_at_idx" ON "audit_logs"("space_id", "entity_type", "entity_id", "created_at");

-- AddForeignKey
ALTER TABLE "space_members" ADD CONSTRAINT "space_members_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "space_members" ADD CONSTRAINT "space_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_settings" ADD CONSTRAINT "card_settings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_card_account_id_fkey" FOREIGN KEY ("card_account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_recurrence_id_fkey" FOREIGN KEY ("recurrence_id") REFERENCES "recurrences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_installment_purchase_id_fkey" FOREIGN KEY ("installment_purchase_id") REFERENCES "installment_purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movements" ADD CONSTRAINT "movements_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_categories" ADD CONSTRAINT "entry_categories_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_categories" ADD CONSTRAINT "entry_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_card_account_id_fkey" FOREIGN KEY ("card_account_id") REFERENCES "accounts"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Regras que o Prisma não escreve sozinho (M2-01). O banco recusa dado errado mesmo se a API errar.

-- Movimento nunca é zero (RNF-DAD-01); linha de categoria é sempre positiva.
ALTER TABLE "movements" ADD CONSTRAINT "movements_amount_not_zero" CHECK ("amount" <> 0);
ALTER TABLE "entry_categories" ADD CONSTRAINT "entry_categories_amount_positive" CHECK ("amount" > 0);

-- Cartão: limite não negativo, dias de 1 a 31 (RF-CAR-01).
ALTER TABLE "card_settings" ADD CONSTRAINT "card_settings_credit_limit_not_negative" CHECK ("credit_limit" >= 0);
ALTER TABLE "card_settings" ADD CONSTRAINT "card_settings_closing_day_range" CHECK ("closing_day" BETWEEN 1 AND 31);
ALTER TABLE "card_settings" ADD CONSTRAINT "card_settings_due_day_range" CHECK ("due_day" BETWEEN 1 AND 31);

-- Fatura: mês AAAA-MM e datas em ordem (RNF-DAD-02).
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_reference_month_format" CHECK ("reference_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_dates_in_order" CHECK ("opens_on" <= "closes_on" AND "closes_on" <= "due_on");

-- Lançamento: ocorrência e parcela vêm sempre em par.
ALTER TABLE "entries" ADD CONSTRAINT "entries_recurrence_pair" CHECK (("recurrence_id" IS NULL) = ("occurrence_date" IS NULL));
ALTER TABLE "entries" ADD CONSTRAINT "entries_installment_pair" CHECK (("installment_purchase_id" IS NULL) = ("installment_number" IS NULL));
ALTER TABLE "entries" ADD CONSTRAINT "entries_installment_number_positive" CHECK ("installment_number" IS NULL OR "installment_number" >= 1);

-- Compra parcelada: de 1 a 99 parcelas, e pelo menos 1 centavo por parcela (motor: maxInstallments).
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_count_range" CHECK ("installment_count" BETWEEN 1 AND 99);
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_total_covers_count" CHECK ("total_amount" >= "installment_count");

-- Recorrência: só entrada ou gasto, valor positivo, limites do recurrenceRuleSchema.
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_kind_income_or_expense" CHECK ("kind" IN ('income', 'expense'));
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_interval_range" CHECK ("interval" BETWEEN 1 AND 120);
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_count_range" CHECK ("count" IS NULL OR "count" BETWEEN 1 AND 1200);
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_day_of_month_range" CHECK ("day_of_month" IS NULL OR "day_of_month" BETWEEN 1 AND 31);
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_end_after_start" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
