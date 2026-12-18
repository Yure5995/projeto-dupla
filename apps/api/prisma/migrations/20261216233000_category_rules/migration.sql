-- Regras de categoria (M3-17, RF-LAN-11): sugerem a categoria das linhas importadas (RF-LAN-04).

-- CreateTable
CREATE TABLE "category_rules" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "pattern" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "category_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "category_rules_category_id_idx" ON "category_rules"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_rules_space_id_pattern_key" ON "category_rules"("space_id", "pattern");

-- AddForeignKey
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- O trecho já chega normalizado: minúsculas sem acento, letras e números separados por um espaço.
ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_pattern_normalized" CHECK ("pattern" ~ '^[a-z0-9]+( [a-z0-9]+)*$' AND char_length("pattern") >= 2);
