// Cliente do encaminhamento ao parceiro (M4-13, `/v1/partner-leads` do M4-12). Mesmo jeito dos outros
// clientes: em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com
// pessoa e parceiros fictícios.
import { call, type Result } from "../entries/client";
import type { PlanView } from "../plans/client";
import { partnerCopy } from "./copy";

export type DataItem = "name" | "contact" | "goal_value" | "income" | "debts";
export type LeadStatus =
  "sending" | "failed" | "sent" | "in_conversation" | "contracted" | "gave_up";

export interface LeadPartner {
  id: string;
  name: string;
  fictitious: boolean;
}

export interface DebtTotals {
  count: number;
  monthlyPayment: number;
  /** Nulo: falta o saldo de alguma dívida. */
  remainingPrincipal: number | null;
}

/** Um pedido, com o que foi de fato enviado. Nulo em `data` é o que a pessoa não autorizou. */
export interface PartnerLead {
  id: string;
  partner: LeadPartner;
  path: PlanView["path"];
  status: LeadStatus;
  items: DataItem[];
  data: {
    name: string;
    contact: string;
    goalValue: number;
    income: number | null;
    debts: DebtTotals | null;
  };
  createdAt: string;
  sentAt: string | null;
  revokedAt: string | null;
  revokeNotice: string;
}

/** O que iria para o parceiro do plano escolhido (RF-PAR-02). */
export interface LeadPreview {
  planId: string;
  partner: LeadPartner;
  partnerAvailable: boolean;
  data: {
    name: string | null;
    contact: string;
    goalValue: number;
    income: number | null;
    debts: DebtTotals;
  };
  consent: { version: string; text: string; revokeNotice: string };
  openLead: PartnerLead | null;
}

export interface Share {
  income: boolean;
  debts: boolean;
}

export interface NewLead {
  planId: string;
  accepted: true;
  consentVersion: string;
  share: Share;
}

export interface PartnerClient {
  readonly mock: boolean;
  /** `plan` e `goalValue` só servem ao mock: a API lê o plano e a meta da pessoa. */
  preview(plan: PlanView, goalValue: number): Promise<Result<LeadPreview>>;
  send(input: NewLead, plan: PlanView, goalValue: number): Promise<Result<PartnerLead>>;
  list(): Promise<Result<PartnerLead[]>>;
  revoke(id: string): Promise<Result<PartnerLead>>;
}

export const httpPartnerClient: PartnerClient = {
  mock: false,
  preview: () => call<LeadPreview>("GET", "/partner-leads/preview"),
  send: (input) => call<PartnerLead>("POST", "/partner-leads", input),
  async list() {
    const result = await call<{ items: PartnerLead[] }>("GET", "/partner-leads");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  revoke: (id) => call<PartnerLead>("POST", `/partner-leads/${id}/revoke`, {}),
};

// ---- Mock ----

const mockPerson = {
  name: "Ana Souza",
  contact: "ana@exemplo.test",
  income: 400000,
  debts: { count: 2, monthlyPayment: 50000, remainingPrincipal: 400000 },
};

/** Mock em memória, sem pedidos no começo. Some ao recarregar a página. */
export function createMockPartnerClient(): PartnerClient {
  let leads: PartnerLead[] = [];
  let next = 1;
  const openLead = (partnerId: string) =>
    leads.find(
      (lead) =>
        lead.partner.id === partnerId &&
        lead.revokedAt === null &&
        lead.status !== "contracted" &&
        lead.status !== "gave_up",
    ) ?? null;
  return {
    mock: true,
    async preview(plan, goalValue) {
      const partner = plan.option.partner;
      if (!partner) return { ok: false, message: partnerCopy.mock.noPartner };
      return {
        ok: true,
        value: {
          planId: plan.id,
          partner,
          partnerAvailable: true,
          data: { ...mockPerson, goalValue },
          consent: {
            version: "exemplo",
            text: partnerCopy.mock.consent(partner.name),
            revokeNotice: partnerCopy.mock.revokeNotice(partner.name),
          },
          openLead: openLead(partner.id),
        },
      };
    },
    async send({ share }, plan, goalValue) {
      const partner = plan.option.partner;
      if (!partner) return { ok: false, message: partnerCopy.mock.noPartner };
      const items: DataItem[] = ["name", "contact", "goal_value"];
      if (share.income) items.push("income");
      if (share.debts) items.push("debts");
      const open = openLead(partner.id);
      if (open && open.status !== "failed") {
        return open.items.join() === items.join()
          ? { ok: true, value: open }
          : { ok: false, message: partnerCopy.mock.alreadyOpen };
      }
      const now = new Date().toISOString();
      // O financiamento fictício falha só na primeira vez, para a tela mostrar a falha e a nova tentativa.
      const fails = plan.path.startsWith("financing") && !open;
      const reused = open && open.items.join() === items.join() ? open : null;
      const lead: PartnerLead = {
        id: reused?.id ?? `mock-pedido-${next++}`,
        partner,
        path: plan.path,
        status: fails ? "failed" : "sent",
        items,
        data: {
          name: mockPerson.name,
          contact: mockPerson.contact,
          goalValue,
          income: share.income ? mockPerson.income : null,
          debts: share.debts ? mockPerson.debts : null,
        },
        createdAt: reused?.createdAt ?? now,
        sentAt: fails ? null : now,
        revokedAt: null,
        revokeNotice: partnerCopy.mock.revokeNotice(partner.name),
      };
      leads = [
        lead,
        ...leads
          .filter((item) => item.id !== lead.id)
          .map((item) => (item.id === open?.id ? { ...item, revokedAt: now } : item)),
      ];
      return fails
        ? { ok: false, message: partnerCopy.mock.deliveryFailed }
        : { ok: true, value: lead };
    },
    async list() {
      return { ok: true, value: leads };
    },
    async revoke(id) {
      const lead = leads.find((item) => item.id === id);
      if (!lead) return { ok: false, message: partnerCopy.mock.notFound };
      const revoked = { ...lead, revokedAt: lead.revokedAt ?? new Date().toISOString() };
      leads = leads.map((item) => (item.id === id ? revoked : item));
      return { ok: true, value: revoked };
    },
  };
}

// Um mock só para as duas telas: o pedido feito em Planejar aparece em "Quem recebeu meus dados".
let mock: PartnerClient | null = null;

export function partnerClient(): PartnerClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpPartnerClient : (mock ??= createMockPartnerClient());
}
