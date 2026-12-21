import { Injectable, Logger } from "@nestjs/common";
import type { MoneyCents } from "@rumo/tipos";
import { moneyCentsSchema } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { AuthErrors } from "../auth/auth.errors";
import { partnerLeadContext } from "../common/crypto/encrypted-fields";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { GoalsService } from "../goals/goals.service";
import { Mailer } from "../mail/mailer";
import type { PartnerLeadData } from "../mail/mailer";
import { PlansService } from "../plans/plans.service";
import type { PlanView } from "../plans/plans.service";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { SpacesService } from "../spaces/spaces.service";
import { PartnerLeadErrors } from "./partner-leads.errors";
import type { CreatePartnerLeadInput } from "./partner-leads.schemas";
import { PARTNER_CONSENT_VERSION, PARTNER_LEAD_TEXTS as T } from "./partner-leads.texts";

/**
 * Depois desse tempo, um envio sem resposta (a API caiu no meio) pode ser tentado de novo. Bem maior que
 * o limite de 10 s do serviço de e-mail, para duas tentativas nunca correrem juntas.
 */
export const SENDING_TIMEOUT_MS = 2 * 60 * 1000;
/** Pedidos novos ao mesmo parceiro em 24 h: revogar e pedir de novo não vira enxurrada de e-mail. */
export const MAX_LEADS_PER_PARTNER_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DataItem = "name" | "contact" | "goal_value" | "income" | "debts";
export type LeadStatusView =
  "sending" | "failed" | "sent" | "in_conversation" | "contracted" | "gave_up";

export interface LeadPartner {
  id: string;
  name: string;
  fictitious: boolean;
}

/** Um pedido na lista "quem recebeu meus dados" (RNF-SEG-33). */
export interface PartnerLeadView {
  id: string;
  partner: LeadPartner;
  path: PlanView["path"];
  status: LeadStatusView;
  /** Itens que a pessoa autorizou. */
  items: DataItem[];
  /** Os valores que foram no e-mail. Em `failed`, os da última tentativa. */
  data: PartnerLeadData;
  createdAt: string;
  /** Quando o e-mail saiu; nulo enquanto não saiu. */
  sentAt: string | null;
  revokedAt: string | null;
  /** O que revogar faz e o que não faz, para mostrar antes de confirmar. */
  revokeNotice: string;
}

/** O que a tela mostra antes do aceite: para quem vai e cada dado, com o valor (RF-PAR-02). */
export interface PartnerLeadPreview {
  planId: string;
  partner: LeadPartner;
  /** Falso quando o parceiro saiu ou não tem e-mail de contato. */
  partnerAvailable: boolean;
  /** `name` nulo: a pessoa precisa preencher o perfil. `income` nulo: não há renda para enviar. */
  data: {
    name: string | null;
    contact: string;
    goalValue: MoneyCents;
    income: MoneyCents | null;
    debts: NonNullable<PartnerLeadData["debts"]>;
  };
  consent: { version: string; text: string; revokeNotice: string };
  /** Pedido ainda aberto com esse parceiro, se houver. */
  openLead: PartnerLeadView | null;
}

/** O que fica cifrado no pedido: para quem foi e o que foi. */
interface LeadPayload {
  to: string;
  data: PartnerLeadData;
}

const leadSelect = {
  id: true,
  path: true,
  status: true,
  payloadCiphertext: true,
  attemptedAt: true,
  createdAt: true,
  sentAt: true,
  consentId: true,
  partner: { select: { id: true, name: true, fictitious: true } },
  consent: { select: { items: true, revokedAt: true } },
} as const;

type LeadRow = {
  id: string;
  path: PlanView["path"];
  status: LeadStatusView;
  payloadCiphertext: Uint8Array;
  attemptedAt: Date;
  createdAt: Date;
  sentAt: Date | null;
  consentId: string;
  partner: LeadPartner;
  consent: { items: DataItem[]; revokedAt: Date | null };
};

const cents = (value: bigint | number): MoneyCents => moneyCentsSchema.parse(Number(value));
const sameItems = (a: DataItem[], b: DataItem[]) =>
  a.length === b.length && a.every((item) => b.includes(item));
/** `sending` antigo demais é envio que se perdeu: conta como falha. */
const currentStatus = (row: Pick<LeadRow, "status" | "attemptedAt">): LeadStatusView =>
  row.status === "sending" && Date.now() - row.attemptedAt.getTime() > SENDING_TIMEOUT_MS
    ? "failed"
    : row.status;

/**
 * Encaminhamento ao parceiro (M4-12, RF-PAR-02, 03, RNF-SEG-33). O pedido vai por e-mail, só com o que a
 * pessoa autorizou, e o registro guarda cifrado o que foi de fato enviado. Nunca leva o CPF.
 *
 * O envio fica fora da transação: primeiro grava o pedido como `sending` (índice único: um aberto por
 * pessoa e parceiro), depois manda, e só então marca `sent`. Se o e-mail falhar, fica `failed`, e repetir
 * usa o mesmo pedido e a mesma chave no serviço de e-mail, que não entrega duas vezes.
 */
@Injectable()
export class PartnerLeadsService {
  private readonly logger = new Logger(PartnerLeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly plans: PlansService,
    private readonly goals: GoalsService,
    private readonly spaces: SpacesService,
    private readonly usage: UsageEventsService,
    private readonly audit: SecurityAuditService,
  ) {}

  /** O que iria para o parceiro do plano de agora. Só lê. */
  async preview(userId: string): Promise<PartnerLeadPreview> {
    const { plan, partner, contactEmail } = await this.planPartner(userId);
    const [data, open] = await Promise.all([
      this.personData(userId),
      this.prisma.partnerLead.findFirst({
        where: { userId, partnerId: partner.id, closedAt: null },
        select: leadSelect,
      }),
    ]);
    return {
      planId: plan.id,
      partner,
      partnerAvailable: contactEmail !== null,
      data,
      consent: {
        version: PARTNER_CONSENT_VERSION,
        text: T.consent(partner.name),
        revokeNotice: T.revokeNotice(partner.name),
      },
      openLead: open ? this.toView(userId, open) : null,
    };
  }

  /** Quem recebeu os dados da pessoa, do mais novo para o mais antigo. */
  async list(userId: string): Promise<PartnerLeadView[]> {
    const rows = await this.prisma.partnerLead.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: leadSelect,
    });
    return rows.map((row) => this.toView(userId, row));
  }

  /** Registra o aceite e manda o pedido. Repetir o mesmo pedido devolve o que já existe, sem outro e-mail. */
  async create(
    userId: string,
    input: CreatePartnerLeadInput,
  ): Promise<{ lead: PartnerLeadView; created: boolean }> {
    if (input.consentVersion !== PARTNER_CONSENT_VERSION)
      throw PartnerLeadErrors.consentTextChanged();
    const { plan, partner, contactEmail } = await this.planPartner(userId);
    if (plan.id !== input.planId) throw PartnerLeadErrors.planChanged();

    const items: DataItem[] = ["name", "contact", "goal_value"];
    if (input.share.income) items.push("income");
    if (input.share.debts) items.push("debts");

    // Pedido que já chegou não depende de o parceiro e o perfil continuarem iguais.
    const delivered = await this.prisma.partnerLead.findFirst({
      where: { userId, partnerId: partner.id, closedAt: null, sentAt: { not: null } },
      select: leadSelect,
    });
    if (delivered) return { lead: this.repeated(userId, delivered, items), created: false };

    if (contactEmail === null) throw PartnerLeadErrors.partnerUnavailable();
    const person = await this.personData(userId);
    if (person.name === null) throw PartnerLeadErrors.nameRequired();
    if (input.share.income && person.income === null) throw PartnerLeadErrors.incomeMissing();
    const payload: LeadPayload = {
      to: contactEmail,
      data: {
        name: person.name,
        contact: person.contact,
        goalValue: person.goalValue,
        income: input.share.income ? person.income : null,
        debts: input.share.debts ? person.debts : null,
      },
    };

    const claimed = await this.claim(userId, plan, partner.id, items, payload);
    if (!claimed.send) return { lead: this.toView(userId, claimed.row), created: false };

    const { row } = claimed;
    try {
      await this.mailer.sendPartnerLead(
        payload.to,
        { reference: row.id, partnerName: partner.name, ...payload.data },
        // Um pedido tem sempre o mesmo conteúdo: com a mesma chave, o serviço de e-mail entrega uma vez só.
        `partner-lead/${row.id}`,
      );
    } catch (error) {
      // No log, só o tipo do erro: nada da pessoa nem do parceiro (RNF-SEG-39).
      this.logger.error(
        `Pedido ao parceiro não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
      );
      await this.finish(row, { status: "failed" });
      throw PartnerLeadErrors.deliveryFailed();
    }
    const sentAt = new Date();
    await this.finish(row, { status: "sent", sentAt });
    // O e-mail já saiu: um problema ao gravar a auditoria não muda o estado do pedido.
    await this.audit.recordQuietly({
      kind: "partner_shared",
      userId,
      details: { leadId: row.id, partnerId: partner.id, items },
    });
    await this.trackSent(plan.path, input.share);
    return { lead: this.toView(userId, { ...row, status: "sent", sentAt }), created: true };
  }

  /**
   * Revoga o consentimento e encerra o pedido. Vale na hora e pode repetir. Não apaga o registro nem o
   * e-mail que o parceiro já recebeu: o texto `revokeNotice` diz isso para a pessoa.
   */
  async revoke(userId: string, id: string): Promise<PartnerLeadView> {
    await this.prisma.$transaction(async (tx) => {
      // A mesma trava do envio: revogar não cruza com uma nova tentativa do mesmo pedido.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const lead = await tx.partnerLead.findFirst({
        where: { id, userId },
        select: { consentId: true, partnerId: true },
      });
      if (!lead) throw PartnerLeadErrors.notFound();
      const now = new Date();
      const revoked = await tx.partnerConsent.updateMany({
        where: { id: lead.consentId, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count > 0)
        await this.audit.record(
          {
            kind: "consent_revoked",
            userId,
            details: { kinds: ["partner"], leadId: id, partnerId: lead.partnerId },
          },
          tx,
        );
      await tx.partnerLead.updateMany({ where: { id, closedAt: null }, data: { closedAt: now } });
    });
    const row = await this.prisma.partnerLead.findFirstOrThrow({
      where: { id, userId },
      select: leadSelect,
    });
    return this.toView(userId, row);
  }

  /**
   * Reserva o envio com a linha da pessoa travada: dois cliques ao mesmo tempo, só um manda. Devolve
   * `send: false` quando o pedido já existe e não é para mandar de novo.
   */
  private async claim(
    userId: string,
    plan: PlanView,
    partnerId: string,
    items: DataItem[],
    payload: LeadPayload,
  ): Promise<{ row: LeadRow; send: boolean }> {
    const content = JSON.stringify(payload);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const open = await tx.partnerLead.findFirst({
        where: { userId, partnerId, closedAt: null },
        select: leadSelect,
      });
      if (open && currentStatus(open) !== "failed") {
        if (!sameItems(open.consent.items, items)) throw PartnerLeadErrors.alreadyOpen();
        return { row: open, send: false };
      }

      // Nova tentativa do pedido que falhou: o mesmo conteúdo usa o mesmo pedido. Se algo mudou, o antigo
      // fica encerrado na lista (pode até ter chegado) e entra um novo, com o aceite novo.
      if (open && this.open(userId, open) === content) {
        const row = await tx.partnerLead.update({
          where: { id: open.id },
          data: {
            planId: plan.id,
            path: plan.path,
            status: "sending",
            attemptedAt: new Date(),
          },
          select: leadSelect,
        });
        return { row, send: true };
      }
      if (open) {
        const now = new Date();
        await tx.partnerConsent.update({
          where: { id: open.consentId },
          data: { revokedAt: now },
        });
        await tx.partnerLead.update({
          where: { id: open.id },
          data: { status: "failed", closedAt: now },
        });
        await this.audit.record(
          {
            kind: "consent_revoked",
            userId,
            details: { kinds: ["partner"], leadId: open.id, partnerId },
          },
          tx,
        );
      }

      const today = await tx.partnerLead.count({
        where: { userId, partnerId, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
      });
      if (today >= MAX_LEADS_PER_PARTNER_PER_DAY) throw PartnerLeadErrors.tooMany();
      const consent = await tx.partnerConsent.create({
        data: { userId, partnerId, items, textVersion: PARTNER_CONSENT_VERSION },
      });
      const row = await tx.partnerLead.create({
        data: {
          userId,
          partnerId,
          consentId: consent.id,
          planId: plan.id,
          path: plan.path,
          payloadCiphertext: this.cipher.encrypt(content, partnerLeadContext(userId)),
        },
        select: leadSelect,
      });
      await this.audit.record(
        {
          kind: "consent_given",
          userId,
          details: {
            kinds: ["partner"],
            leadId: row.id,
            partnerId,
            items,
            textVersion: PARTNER_CONSENT_VERSION,
          },
        },
        tx,
      );
      return { row, send: true };
    });
  }

  /** Fecha a tentativa, só se ela ainda for a última. */
  private async finish(
    row: LeadRow,
    data: { status: "failed" } | { status: "sent"; sentAt: Date },
  ): Promise<void> {
    await this.prisma.partnerLead.updateMany({
      where: { id: row.id, status: "sending", attemptedAt: row.attemptedAt },
      data,
    });
  }

  private repeated(userId: string, row: LeadRow, items: DataItem[]): PartnerLeadView {
    if (!sameItems(row.consent.items, items)) throw PartnerLeadErrors.alreadyOpen();
    return this.toView(userId, row);
  }

  /** O plano que vale e o parceiro dele. `contactEmail` nulo: parceiro arquivado ou sem contato. */
  private async planPartner(
    userId: string,
  ): Promise<{ plan: PlanView; partner: LeadPartner; contactEmail: string | null }> {
    const plan = await this.plans.current(userId);
    if (!plan) throw PartnerLeadErrors.noPlan();
    if (!plan.option.partner) throw PartnerLeadErrors.planWithoutPartner();
    const row = await this.prisma.partner.findUnique({
      where: { id: plan.option.partner.id },
      select: { id: true, name: true, fictitious: true, contactEmail: true, archivedAt: true },
    });
    if (!row) throw PartnerLeadErrors.partnerUnavailable();
    const { contactEmail, archivedAt, ...partner } = row;
    return { plan, partner, contactEmail: archivedAt ? null : contactEmail };
  }

  /** Os dados da pessoa, na hora. Das dívidas vai só o total: nunca a descrição nem cada uma. */
  private async personData(userId: string): Promise<PartnerLeadPreview["data"]> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const [user, goal, income, debts] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { name: true, emailCiphertext: true },
      }),
      this.goals.get(userId),
      this.plans.monthlyIncome(userId),
      this.prisma.debt.findMany({
        where: { spaceId, deletedAt: null },
        select: { monthlyPayment: true, remainingPrincipal: true },
      }),
    ]);
    if (!user) throw AuthErrors.unauthenticated();
    if (!goal) throw PartnerLeadErrors.noPlan();
    const unknown = debts.some((debt) => debt.remainingPrincipal === null);
    return {
      name: user.name,
      contact: this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
      goalValue: goal.target,
      income: income > 0 ? income : null,
      debts: {
        count: debts.length,
        monthlyPayment: cents(debts.reduce((sum, debt) => sum + debt.monthlyPayment, 0n)),
        remainingPrincipal: unknown
          ? null
          : cents(debts.reduce((sum, debt) => sum + (debt.remainingPrincipal ?? 0n), 0n)),
      },
    };
  }

  private open(userId: string, row: Pick<LeadRow, "payloadCiphertext">): string {
    return this.cipher.decrypt(row.payloadCiphertext, partnerLeadContext(userId));
  }

  private toView(userId: string, row: LeadRow): PartnerLeadView {
    const payload = JSON.parse(this.open(userId, row)) as LeadPayload;
    return {
      id: row.id,
      partner: row.partner,
      path: row.path,
      status: currentStatus(row),
      items: row.consent.items,
      data: payload.data,
      createdAt: row.createdAt.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null,
      revokedAt: row.consent.revokedAt?.toISOString() ?? null,
      revokeNotice: T.revokeNotice(row.partner.name),
    };
  }

  /** Só o caminho e quais itens opcionais foram, sem valor nem pessoa. Falha aqui não desfaz o envio. */
  private async trackSent(
    path: PlanView["path"],
    share: { income: boolean; debts: boolean },
  ): Promise<void> {
    await this.usage
      .track("partner_lead_sent", { path, income: share.income, debts: share.debts })
      .catch((error: unknown) => {
        this.logger.error(
          `Evento partner_lead_sent não foi gravado: ${error instanceof Error ? error.name : "erro"}`,
        );
      });
  }
}
