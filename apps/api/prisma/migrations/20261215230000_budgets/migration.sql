-- CreateTable
CREATE TABLE "budgets" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "reserve" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_limits" (
    "id" UUID NOT NULL,
    "budget_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "budget_limits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "budgets_space_id_month_key" ON "budgets"("space_id", "month");

-- CreateIndex
CREATE INDEX "budget_limits_category_id_idx" ON "budget_limits"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_limits_budget_id_category_id_key" ON "budget_limits"("budget_id", "category_id");

-- AddForeignKey
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "budgets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Regras que o Prisma não escreve (RNF-DAD-04): mês no formato AAAA-MM, limite positivo e valor guardado nunca negativo.
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_month_format" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_reserve_not_negative" CHECK ("reserve" >= 0);
ALTER TABLE "budget_limits" ADD CONSTRAINT "budget_limits_amount_positive" CHECK ("amount" > 0);
