import type { UsageEventsService } from "../analytics/usage-events.service";
import { Prisma } from "../generated/prisma/client";
import type { LeadStatus, PrismaClient } from "../generated/prisma/client";
import { LEAD_STATUS_TEXTS as T } from "./partner-leads.texts";

/** Estados que a dupla põe à mão. `sending` e `failed` são só do envio. */
export const MANUAL_STATUSES = ["sent", "in_conversation", "contracted", "gave_up"] as const;
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

const CLOSING: readonly string[] = ["contracted", "gave_up"];

/** Por que o estado não mudou. O script mostra a mensagem; o painel (M7-07) responde pelo motivo. */
export class LeadStatusError extends Error {
  constructor(
    readonly reason: "not_found" | "not_sent" | "other_open",
    options?: ErrorOptions,
  ) {
    super({ not_found: T.notFound, not_sent: T.notSent, other_open: T.otherOpen }[reason], options);
  }
}

export interface LeadStatusChange {
  changed: boolean;
  /** De quem é o pedido, para a auditoria do painel. */
  userId: string;
  from: LeadStatus;
}

/**
 * Muda o estado de um pedido no banco (RF-PAR-03), sem o evento de uso. Aceita uma transação, para o painel
 * gravar a auditoria junto. Contratado e desistiu encerram o pedido; voltar atrás reabre, menos se a pessoa já
 * revogou.
 */
export async function changeLeadStatus(
  db: Pick<Prisma.TransactionClient, "partnerLead">,
  id: string,
  status: ManualStatus,
): Promise<LeadStatusChange> {
  const lead = await db.partnerLead.findUnique({
    where: { id },
    select: {
      userId: true,
      status: true,
      sentAt: true,
      closedAt: true,
      consent: { select: { revokedAt: true } },
    },
  });
  if (!lead) throw new LeadStatusError("not_found");
  if (lead.sentAt === null) throw new LeadStatusError("not_sent");
  const result = { userId: lead.userId, from: lead.status };
  if (lead.status === status) return { ...result, changed: false };

  const closes = CLOSING.includes(status) || lead.consent.revokedAt !== null;
  try {
    const { count } = await db.partnerLead.updateMany({
      where: { id, status: lead.status, consent: { revokedAt: lead.consent.revokedAt } },
      data: { status, closedAt: closes ? (lead.closedAt ?? new Date()) : null },
    });
    if (count === 0) return changeLeadStatus(db, id, status);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new LeadStatusError("other_open", { cause: error });
    throw error;
  }
  return { ...result, changed: true };
}

/** Alimenta a métrica de conversão (M7-05): só o estado, nunca qual pedido. */
export const trackLeadStatus = (
  usage: Pick<UsageEventsService, "track">,
  change: LeadStatusChange,
  to: ManualStatus,
) => usage.track("partner_lead_status_changed", { from: change.from, to });

/** Muda o estado pelo script (`leads:status`), com o evento de uso. O painel usa o `changeLeadStatus`. */
export async function setLeadStatus(
  prisma: PrismaClient,
  usage: Pick<UsageEventsService, "track">,
  id: string,
  status: ManualStatus,
): Promise<{ changed: boolean }> {
  const change = await changeLeadStatus(prisma, id, status);
  if (change.changed) await trackLeadStatus(usage, change, status);
  return { changed: change.changed };
}

/** Pedidos abertos que chegaram ao parceiro, para a dupla achar o código. Sem dado da pessoa. */
export async function listOpenLeads(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.partnerLead.findMany({
    where: { closedAt: null, sentAt: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { id: true, status: true, sentAt: true, partner: { select: { name: true } } },
  });
  return rows.map((r) => `${r.id}  ${r.status}  ${r.sentAt!.toISOString()}  ${r.partner.name}`);
}
