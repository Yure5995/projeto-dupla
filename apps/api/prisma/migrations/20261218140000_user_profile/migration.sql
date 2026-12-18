-- Perfil: nome e cidade (M2-20, RF-CON-09). Opcionais: as contas que já existem ficam com os dois vazios.

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "city" VARCHAR(80),
ADD COLUMN     "name" VARCHAR(80);
