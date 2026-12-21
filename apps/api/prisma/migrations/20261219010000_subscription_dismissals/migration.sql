-- "Não é assinatura" (M3-28, RF-ASS-02): o Rumo não pergunta de novo sobre essas cobranças importadas.

-- CreateTable
CREATE TABLE "subscription_dismissals" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_dismissals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_dismissals_space_id_key_key" ON "subscription_dismissals"("space_id", "key");

-- AddForeignKey
ALTER TABLE "subscription_dismissals" ADD CONSTRAINT "subscription_dismissals_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A chave já chega no formato do `subscriptionKey` do motor: minúsculas sem acento, só letras, separadas por um espaço.
ALTER TABLE "subscription_dismissals" ADD CONSTRAINT "subscription_dismissals_key_normalized" CHECK ("key" ~ '^[a-z]+( [a-z]+)*$');
