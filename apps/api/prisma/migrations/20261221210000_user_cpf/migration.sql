-- CPF no cadastro (M2-24). Cifrado, com índice cego (HMAC) para ter uma conta por CPF.
-- As contas que já existem ficam com os dois vazios.

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "cpf_ciphertext" BYTEA,
ADD COLUMN     "cpf_hash" BYTEA;

-- CreateIndex
CREATE UNIQUE INDEX "users_cpf_hash_key" ON "users"("cpf_hash");

-- Os dois juntos ou nenhum: CPF sem índice deixaria abrir uma segunda conta.
ALTER TABLE "users" ADD CONSTRAINT "users_cpf_both_or_none" CHECK (("cpf_ciphertext" IS NULL) = ("cpf_hash" IS NULL));
