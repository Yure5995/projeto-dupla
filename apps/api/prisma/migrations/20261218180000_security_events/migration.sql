-- Log de auditoria de segurança (M7-03, RNF-SEG-10 e RNF-SEG-38): separado e só de acréscimo.
-- CreateEnum
CREATE TYPE "security_event_kind" AS ENUM ('login_succeeded', 'login_failed', 'contact_change_requested', 'contact_change_confirmed', 'contact_change_cancelled', 'contact_change_completed', 'data_exported', 'account_deleted', 'consent_given', 'consent_revoked', 'partner_shared', 'admin_access');

-- CreateTable
CREATE TABLE "security_events" (
    "id" UUID NOT NULL,
    "kind" "security_event_kind" NOT NULL,
    "user_id" UUID,
    "actor_user_id" UUID,
    "details" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "security_events_user_id_occurred_at_idx" ON "security_events"("user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "security_events_kind_occurred_at_idx" ON "security_events"("kind", "occurred_at");


-- Só de acréscimo (RNF-SEG-38): ninguém muda uma linha, e uma linha só pode ser apagada depois de
-- 6 meses (a limpeza do M7-10). TRUNCATE não passa pelos gatilhos de linha, então também é recusado.
CREATE FUNCTION "security_events_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'security_events é só de acréscimo: não pode ser alterado';
  END IF;
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'security_events é só de acréscimo: não pode ser esvaziado';
  END IF;
  IF OLD."occurred_at" > CURRENT_TIMESTAMP - INTERVAL '6 months' THEN
    RAISE EXCEPTION 'security_events guarda cada registro por no mínimo 6 meses';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "security_events_no_update_or_early_delete"
BEFORE UPDATE OR DELETE ON "security_events"
FOR EACH ROW EXECUTE FUNCTION "security_events_append_only"();

CREATE TRIGGER "security_events_no_truncate"
BEFORE TRUNCATE ON "security_events"
FOR EACH STATEMENT EXECUTE FUNCTION "security_events_append_only"();
