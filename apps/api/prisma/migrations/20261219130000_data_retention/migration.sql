-- Limpeza automática (M7-10, RNF-SEG-34): colunas da conta parada. Só acrescenta, sem apagar nada.
ALTER TABLE "users" ADD COLUMN "last_used_at" TIMESTAMPTZ(3),
ADD COLUMN "inactivity_notice_claimed_at" TIMESTAMPTZ(3),
ADD COLUMN "inactivity_notice_sent_at" TIMESTAMPTZ(3);
