-- Painel de encaminhamentos e parceiros (M7-07, RF-ADM-03 e 04): cada mudança feita por um admin vai para o
-- log de auditoria. Só acrescenta valores ao enum; nenhuma tabela nova.
-- AlterEnum
ALTER TYPE "security_event_kind" ADD VALUE 'admin_lead_status_changed';
ALTER TYPE "security_event_kind" ADD VALUE 'admin_partner_changed';
