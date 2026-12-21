import type { UsageEventsService } from "../analytics/usage-events.service";
import { Prisma } from "../generated/prisma/client";
import type { PrismaClient } from "../generated/prisma/client";
import { LEAD_STATUS_TEXTS as T } from "./partner-leads.texts";

/** Estados que a dupla põe à mão. `sending` e `failed` são só do envio. */
export const MANUAL_STATUSES = ["sent", "in_conversation", "contracted", "gave_up"] as const;
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

const CLOSING: readonly string[] = ["contracted", "gave_up"];

/**
 * Muda o estado de um pedido (RF-PAR-03). Até a tela de administração (M7-07), a dupla usa pelo script.
 * Contratado e desistiu encerram o pedido; voltar atrás reabre, menos se a pessoa já revogou.
 */
export async function setLeadStatus(
  prisma: PrismaClient,
  usage: Pick<UsageEventsService, "track">,
  id: string,
  status: ManualStatus,
): Promise<{ changed: boolean }> {
  const lead = await prisma.partnerLead.findUnique({
    where: { id },
    select: {
      status: true,
      sentAt: true,
      closedAt: true,
      consent: { select: { revokedAt: true } },
    },
  });
  if (!lead) throw new Error(T.notFound);
  if (lead.sentAt === null) throw new Error(T.notSent);
  if (lead.status === status) return { changed: false };

  const closes = CLOSING.includes(status) || lead.consent.revokedAt !== null;
  try {
    const { count } = await prisma.partnerLead.updateMany({
      where: { id, status: lead.status, consent: { revokedAt: lead.consent.revokedAt } },
      data: { status, closedAt: closes ? (lead.closedAt ?? new Date()) : null },
    });
    if (count === 0) return setLeadStatus(prisma, usage, id, status);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new Error(T.otherOpen, { cause: error });
    throw error;
  }
  // Alimenta a métrica de conversão (M7-05): só o estado, nunca qual pedido.
  await usage.track("partner_lead_status_changed", { from: lead.status, to: status });
  return { changed: true };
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
