-- AlterTable
ALTER TABLE "entries" ADD COLUMN     "store_id" UUID;

-- CreateTable
CREATE TABLE "stores" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "name_key" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_items" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "quantity_milli" INTEGER NOT NULL,
    "unit_price" BIGINT NOT NULL,

    CONSTRAINT "entry_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stores_space_id_name_key_key" ON "stores"("space_id", "name_key");

-- CreateIndex
CREATE UNIQUE INDEX "entry_items_entry_id_position_key" ON "entry_items"("entry_id", "position");

-- CreateIndex
CREATE INDEX "entries_store_id_idx" ON "entries"("store_id");

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_items" ADD CONSTRAINT "entry_items_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Regras que o Prisma não escreve: nome sem só espaços, chave sempre em minúsculas, quantidade e preço acima de zero.
ALTER TABLE "stores" ADD CONSTRAINT "stores_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "stores" ADD CONSTRAINT "stores_name_key_lower" CHECK ("name_key" = lower("name_key"));
ALTER TABLE "entry_items" ADD CONSTRAINT "entry_items_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "entry_items" ADD CONSTRAINT "entry_items_positive" CHECK ("position" > 0 AND "quantity_milli" > 0 AND "unit_price" > 0);
