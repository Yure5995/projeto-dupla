import { Injectable } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import type { PartnerTerms } from "../generated/prisma/client";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AdminPartnerErrors as E } from "./admin-partners.errors";
import type {
  CreatePartnerInput,
  ListAdminLeadsInput,
  UpdatePartnerInput,
} from "./admin-partners.schemas";
import {
  changeLeadStatus,
  LeadStatusError,
  type ManualStatus,
  trackLeadStatus,
} from "./lead-status";
import { isRealEmail, PastTermsError, saveTerms, type Terms } from "./load-partners";
import { ConsortiumTerms, FinancingTerms } from "./partners.schemas";

const PAGE = 50;

const leadSelect = {
  id: true,
  userId: true,
  path: true,
  status: true,
  createdAt: true,
  sentAt: true,
  closedAt: true,
  partner: { select: { id: true, name: true } },
  consent: { select: { revokedAt: true } },
} satisfies Prisma.PartnerLeadSelect;
type LeadRow = Prisma.PartnerLeadGetPayload<{ select: typeof leadSelect }>;

/** Pedido no painel: sem nome, contato nem o que foi enviado. Quem é a pessoa não aparece. */
export interface AdminLeadView {
  id: string;
  partner: { id: string; name: string };
  path: string;
  status: string;
  /** A pessoa revogou o aceite: o pedido fica só como registro. */
  revoked: boolean;
  createdAt: string;
  sentAt: string | null;
  closedAt: string | null;
}

export interface AdminTermsView {
  id: string;
  assetKind: string;
  validFrom: string;
  /** A linha que vale hoje para esse bem. As de data futura ainda não valem; as anteriores são histórico. */
  current: boolean;
  maxMonths: number;
  commissionRate: number;
  adminFeeRate: number | null;
  reserveFundRate: number | null;
  monthlyRate: number | null;
  /** Centavos. */
  upfrontFees: number | null;
  /** Centavos. */
  monthlyFees: number | null;
  iofRate: number | null;
}

export interface AdminPartnerView {
  id: string;
  key: string;
  kind: string;
  name: string;
  fictitious: boolean;
  /** Sai mascarado, como todo e-mail no painel (RNF-SEG-40). */
  contactEmail: string | null;
  active: boolean;
  updatedAt: string;
  terms: AdminTermsView[];
}

const leadView = (row: LeadRow): AdminLeadView => ({
  id: row.id,
  partner: row.partner,
  path: row.path,
  status: row.status,
  revoked: row.consent.revokedAt !== null,
  createdAt: row.createdAt.toISOString(),
  sentAt: row.sentAt?.toISOString() ?? null,
  closedAt: row.closedAt?.toISOString() ?? null,
});

const cents = (value: bigint | null) => (value === null ? null : Number(value));

function termsView(rows: readonly PartnerTerms[], today: string): AdminTermsView[] {
  const sorted = [...rows].sort(
    (a, b) =>
      a.assetKind.localeCompare(b.assetKind) || b.validFrom.getTime() - a.validFrom.getTime(),
  );
  const currentId = new Map<string, string>();
  for (const row of sorted) {
    if (!currentId.has(row.assetKind) && dbToCivilDate(row.validFrom) <= today)
      currentId.set(row.assetKind, row.id);
  }
  return sorted.map((row) => ({
    id: row.id,
    assetKind: row.assetKind,
    validFrom: dbToCivilDate(row.validFrom),
    current: currentId.get(row.assetKind) === row.id,
    maxMonths: row.maxMonths,
    commissionRate: row.commissionRate,
    adminFeeRate: row.adminFeeRate,
    reserveFundRate: row.reserveFundRate,
    monthlyRate: row.monthlyRate,
    upfrontFees: cents(row.upfrontFees),
    monthlyFees: cents(row.monthlyFees),
    iofRate: row.iofRate,
  }));
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Encaminhamentos e parceiros no painel (M7-07, RF-ADM-03 e 04). Usa as tabelas do M4-11 e do M4-12, sem tabela
 * nova. Toda mudança grava na auditoria (M7-03) na mesma transação: se o registro falha, a mudança não acontece.
 * Ver a lista de pedidos também grava, um `admin_access` por pessoa que aparece (quem viu o quê, RNF-SEG-10).
 */
@Injectable()
export class AdminPartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: SecurityAuditService,
    private readonly usage: UsageEventsService,
    private readonly options: { production: boolean; today?: () => string },
  ) {}

  private today(): string {
    return this.options.today?.() ?? todayInSaoPaulo();
  }

  async listLeads(adminUserId: string, query: ListAdminLeadsInput) {
    const limit = query.limit ?? PAGE;
    const rows = await this.prisma.partnerLead.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.partnerId ? { partnerId: query.partnerId } : {}),
        ...(query.cursor ? { id: { lt: query.cursor } } : {}),
      },
      // Os códigos são UUID v7: do mais novo para o mais antigo.
      orderBy: { id: "desc" },
      take: limit + 1,
      select: leadSelect,
    });
    const page = rows.slice(0, limit);
    const people = [...new Set(page.map((row) => row.userId))];
    await this.prisma.$transaction(async (tx) => {
      for (const userId of people) {
        await this.audit.record(
          {
            kind: "admin_access",
            userId,
            actorUserId: adminUserId,
            details: { view: "partnerLeads" },
          },
          tx,
        );
      }
    });
    return {
      items: page.map(leadView),
      nextCursor: rows.length > limit ? page.at(-1)!.id : null,
    };
  }

  async changeLeadStatus(adminUserId: string, id: string, status: ManualStatus) {
    let change;
    try {
      change = await this.prisma.$transaction(async (tx) => {
        const result = await changeLeadStatus(tx, id, status);
        if (result.changed) {
          await this.audit.record(
            {
              kind: "admin_lead_status_changed",
              userId: result.userId,
              actorUserId: adminUserId,
              details: { leadId: id, from: result.from, to: status },
            },
            tx,
          );
        }
        return result;
      });
    } catch (error) {
      if (error instanceof LeadStatusError) {
        throw {
          not_found: E.leadNotFound,
          not_sent: E.leadNotSent,
          other_open: E.leadOtherOpen,
        }[error.reason]();
      }
      throw error;
    }
    if (change.changed) await trackLeadStatus(this.usage, change, status);
    const row = await this.prisma.partnerLead.findUniqueOrThrow({
      where: { id },
      select: leadSelect,
    });
    return leadView(row);
  }

  async listPartners(): Promise<AdminPartnerView[]> {
    const rows = await this.prisma.partner.findMany({
      orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
      include: { terms: true },
    });
    const today = this.today();
    return rows.map((row) => this.partnerView(row, today));
  }

  async createPartner(adminUserId: string, input: CreatePartnerInput): Promise<AdminPartnerView> {
    this.checkFictitious(input.fictitious, input.contactEmail);
    const seen = new Set(input.terms.map((t) => `${t.assetKind} ${t.validFrom}`));
    if (seen.size !== input.terms.length) throw E.repeatedTerms();
    const today = this.today();
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const partner = await tx.partner.create({
          data: {
            key: input.key,
            kind: input.kind,
            name: input.name,
            fictitious: input.fictitious,
            contactEmail: input.contactEmail ?? null,
          },
        });
        // Parceiro novo não tem histórico: qualquer data entra.
        for (const terms of input.terms)
          await saveTerms(tx, partner.id, partner.key, [], terms, today);
        await this.audit.record(
          {
            kind: "admin_partner_changed",
            actorUserId: adminUserId,
            details: { partnerId: partner.id, action: "created", termsCount: input.terms.length },
          },
          tx,
        );
        return partner.id;
      });
      return this.partner(id);
    } catch (error) {
      if (isUniqueViolation(error)) throw E.keyTaken();
      throw error;
    }
  }

  async updatePartner(
    adminUserId: string,
    id: string,
    input: UpdatePartnerInput,
  ): Promise<AdminPartnerView> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.partner.findUnique({ where: { id } });
      if (!current) throw E.partnerNotFound();
      if (input.contactEmail !== undefined)
        this.checkFictitious(current.fictitious, input.contactEmail);
      const data = {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.contactEmail === undefined ? {} : { contactEmail: input.contactEmail }),
        ...(input.active === undefined
          ? {}
          : { archivedAt: input.active ? null : (current.archivedAt ?? new Date()) }),
      };
      const changed = [
        input.name !== undefined && input.name !== current.name && "name",
        input.contactEmail !== undefined &&
          input.contactEmail !== current.contactEmail &&
          "contact",
        input.active !== undefined && input.active !== (current.archivedAt === null) && "active",
      ].filter((field): field is string => !!field);
      if (changed.length === 0) return;
      await tx.partner.update({ where: { id }, data });
      await this.audit.record(
        {
          kind: "admin_partner_changed",
          actorUserId: adminUserId,
          details: { partnerId: id, action: "updated", fields: changed },
        },
        tx,
      );
    });
    return this.partner(id);
  }

  /** Grava uma linha de taxas: nova data cria; mesma data, ainda no futuro, corrige. */
  async saveTerms(
    adminUserId: string,
    id: string,
    input: unknown,
  ): Promise<{ partner: AdminPartnerView; created: boolean }> {
    const today = this.today();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const partner = await tx.partner.findUnique({ where: { id }, include: { terms: true } });
      if (!partner) throw E.partnerNotFound();
      const parsed = (partner.kind === "consortium" ? ConsortiumTerms : FinancingTerms).safeParse(
        input,
      );
      // O corpo já passou pelo `SaveTermsDto`: se não serve para este parceiro, é do outro tipo.
      if (!parsed.success) throw E.termsKindMismatch();
      let result;
      try {
        result = await saveTerms(
          tx,
          partner.id,
          partner.key,
          partner.terms,
          parsed.data as Terms,
          today,
        );
      } catch (error) {
        if (error instanceof PastTermsError) throw E.pastTerms();
        throw error;
      }
      if (result !== "unchanged") {
        await this.audit.record(
          {
            kind: "admin_partner_changed",
            actorUserId: adminUserId,
            details: {
              partnerId: id,
              action: result === "created" ? "termsCreated" : "termsUpdated",
              assetKind: parsed.data.assetKind,
              validFrom: parsed.data.validFrom,
            },
          },
          tx,
        );
      }
      return result;
    });
    return { partner: await this.partner(id), created: outcome === "created" };
  }

  private checkFictitious(fictitious: boolean, contactEmail: string | null | undefined) {
    if (fictitious && this.options.production) throw E.fictitiousInProduction();
    if (fictitious && isRealEmail(contactEmail)) throw E.realEmailInFictitious();
  }

  private async partner(id: string): Promise<AdminPartnerView> {
    const row = await this.prisma.partner.findUniqueOrThrow({
      where: { id },
      include: { terms: true },
    });
    return this.partnerView(row, this.today());
  }

  private partnerView(
    row: Prisma.PartnerGetPayload<{ include: { terms: true } }>,
    today: string,
  ): AdminPartnerView {
    return {
      id: row.id,
      key: row.key,
      kind: row.kind,
      name: row.name,
      fictitious: row.fictitious,
      contactEmail: row.contactEmail,
      active: row.archivedAt === null,
      updatedAt: row.updatedAt.toISOString(),
      terms: termsView(row.terms, today),
    };
  }
}
