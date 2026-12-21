import { todayInSaoPaulo } from "@rumo/motor";
import { call, failure, unexpected, type AuthFailure, type AuthResult } from "../../auth/client";

// Cliente das telas de encaminhamentos e parceiros (M7-08), no formato das rotas do M7-07 (docs/PAINEL-ADMIN.md).
// Como o resto do painel: em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa dados de exemplo.

export type LeadStatus =
  "sending" | "failed" | "sent" | "in_conversation" | "contracted" | "gave_up";
/** Estados que a dupla põe à mão. `sending` e `failed` são só do envio. */
export const manualStatuses = ["sent", "in_conversation", "contracted", "gave_up"] as const;
export type ManualStatus = (typeof manualStatuses)[number];
export const leadStatuses = ["sending", "failed", ...manualStatuses] as const;

export interface AdminLead {
  id: string;
  partner: { id: string; name: string };
  path: string;
  status: LeadStatus;
  /** A pessoa revogou o aceite: o pedido fica só como registro. */
  revoked: boolean;
  createdAt: string;
  sentAt: string | null;
  closedAt: string | null;
}

export type PartnerKind = "consortium" | "financing";
export type AssetKind = "car" | "motorcycle" | "real_estate";
export const assetKinds: readonly AssetKind[] = ["car", "motorcycle", "real_estate"];

/** Linha de taxas como a API recebe: taxas em pontos-base (1% = 100) e valores em centavos. */
export type TermsInput =
  | {
      assetKind: AssetKind;
      validFrom: string;
      maxMonths: number;
      commissionRate: number;
      adminFeeRate: number;
      reserveFundRate: number;
    }
  | {
      assetKind: AssetKind;
      validFrom: string;
      maxMonths: number;
      commissionRate: number;
      monthlyRate: number;
      upfrontFees: number;
      monthlyFees: number;
      iofRate: number;
    };

export interface AdminTerms {
  id: string;
  assetKind: AssetKind;
  validFrom: string;
  /** A linha que vale hoje para esse bem. */
  current: boolean;
  maxMonths: number;
  commissionRate: number;
  adminFeeRate: number | null;
  reserveFundRate: number | null;
  monthlyRate: number | null;
  upfrontFees: number | null;
  monthlyFees: number | null;
  iofRate: number | null;
}

export interface AdminPartner {
  id: string;
  key: string;
  kind: PartnerKind;
  name: string;
  fictitious: boolean;
  /** Sempre mascarado pela API. */
  contactEmail: string | null;
  active: boolean;
  updatedAt: string;
  terms: AdminTerms[];
}

export interface NewPartner {
  key: string;
  kind: PartnerKind;
  name: string;
  fictitious: boolean;
  contactEmail?: string;
  terms: TermsInput[];
}

export interface PartnerChange {
  name?: string;
  contactEmail?: string | null;
  active?: boolean;
}

export interface LeadFilter {
  status?: LeadStatus | undefined;
  partnerId?: string | undefined;
  cursor?: string | undefined;
}

export interface PartnersClient {
  listLeads(
    filter: LeadFilter,
  ): Promise<AuthResult<{ items: AdminLead[]; nextCursor: string | null }>>;
  changeLeadStatus(id: string, status: ManualStatus): Promise<AuthResult<{ lead: AdminLead }>>;
  listPartners(): Promise<AuthResult<{ items: AdminPartner[] }>>;
  createPartner(input: NewPartner): Promise<AuthResult<{ partner: AdminPartner }>>;
  updatePartner(id: string, change: PartnerChange): Promise<AuthResult<{ partner: AdminPartner }>>;
  /** `created`: entrou uma data nova (201). Falso: corrigiu uma data futura ou já estava igual (200). */
  saveTerms(
    id: string,
    terms: TermsInput,
  ): Promise<AuthResult<{ partner: AdminPartner; created: boolean }>>;
}

/** Itens por página. A API aceita de 1 a 100. */
export const leadsPage = 20;

const invalid: AuthFailure = { ok: false, code: "unexpected_error", message: unexpected };

const isLead = (value: unknown): value is AdminLead =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as AdminLead).id === "string" &&
  typeof (value as AdminLead).status === "string";

const isPartner = (value: unknown): value is AdminPartner =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as AdminPartner).id === "string" &&
  Array.isArray((value as AdminPartner).terms);

async function request<T extends object>(
  path: string,
  method: string,
  body: unknown,
  accept: (data: unknown, status: number) => T | null,
): Promise<AuthResult<T>> {
  const response = await call(`/api/v1/admin${path}`, body, method);
  if (response?.status !== 200 && response?.status !== 201) return failure(response);
  const data: unknown = await response.json().catch(() => null);
  const value = accept(data, response.status);
  return value ? { ok: true, ...value } : invalid;
}

const partnerResult = (data: unknown) => (isPartner(data) ? { partner: data } : null);

export const httpPartnersClient: PartnersClient = {
  listLeads(filter) {
    const query = new URLSearchParams({ limit: String(leadsPage) });
    if (filter.status) query.set("status", filter.status);
    if (filter.partnerId) query.set("partnerId", filter.partnerId);
    if (filter.cursor) query.set("cursor", filter.cursor);
    return request(`/partner-leads?${query}`, "GET", undefined, (data) => {
      const { items, nextCursor } = (data ?? {}) as { items?: unknown; nextCursor?: unknown };
      return Array.isArray(items) &&
        items.every(isLead) &&
        (nextCursor === null || typeof nextCursor === "string")
        ? { items, nextCursor }
        : null;
    });
  },
  changeLeadStatus: (id, status) =>
    request(`/partner-leads/${encodeURIComponent(id)}`, "PATCH", { status }, (data) =>
      isLead(data) ? { lead: data } : null,
    ),
  listPartners: () =>
    request("/partners", "GET", undefined, (data) => {
      const { items } = (data ?? {}) as { items?: unknown };
      return Array.isArray(items) && items.every(isPartner) ? { items } : null;
    }),
  createPartner: (input) => request("/partners", "POST", input, partnerResult),
  updatePartner: (id, change) =>
    request(`/partners/${encodeURIComponent(id)}`, "PATCH", change, partnerResult),
  saveTerms: (id, terms) =>
    request(`/partners/${encodeURIComponent(id)}/terms`, "PUT", terms, (data, status) =>
      isPartner(data) ? { partner: data, created: status === 201 } : null,
    ),
};

/** E-mail como a máscara do painel deixa: "c***@parceiro.test". */
const mask = (email: string) => `${email.slice(0, 1)}***${email.slice(email.lastIndexOf("@"))}`;

const fail = (code: string, message: string): AuthFailure => ({ ok: false, code, message });

const isTestEmail = (email: string) => /\.(test|example|invalid|localhost)$/i.test(email);

/**
 * Dados de exemplo, em memória, no formato do M7-07. Para testar os erros: chave `teste-consorcio` já existe,
 * nome que começa com "erro" simula o servidor fora do ar, e o pedido mais novo encerrado tem outro aberto com o
 * mesmo parceiro (não reabre).
 */
export function createMockPartnersClient(now = () => new Date()): PartnersClient {
  const today = () => todayInSaoPaulo(now());
  let sequence = 0;
  const id = () => `00000000-0000-7000-8000-${String(++sequence).padStart(12, "0")}`;

  const consortium: AdminPartner = {
    id: id(),
    key: "teste-consorcio",
    kind: "consortium",
    name: "Consórcio Teste (fictício)",
    fictitious: true,
    contactEmail: mask("consorcio@parceiro.test"),
    active: true,
    updatedAt: "2026-12-01T12:00:00.000Z",
    terms: [],
  };
  const financing: AdminPartner = {
    id: id(),
    key: "teste-financiamento",
    kind: "financing",
    name: "Financiamento Teste (fictício)",
    fictitious: true,
    contactEmail: mask("financiamento@parceiro.test"),
    active: true,
    updatedAt: "2026-12-01T12:00:00.000Z",
    terms: [],
  };
  const partners = [consortium, financing];
  const rows = new Map<string, (TermsInput & { id: string })[]>([
    [
      consortium.id,
      [
        {
          id: id(),
          assetKind: "car",
          validFrom: "2026-06-01",
          maxMonths: 80,
          commissionRate: 100,
          adminFeeRate: 1400,
          reserveFundRate: 200,
        },
        {
          id: id(),
          assetKind: "car",
          validFrom: "2026-12-01",
          maxMonths: 80,
          commissionRate: 100,
          adminFeeRate: 1500,
          reserveFundRate: 200,
        },
        {
          id: id(),
          assetKind: "motorcycle",
          validFrom: "2026-12-01",
          maxMonths: 60,
          commissionRate: 100,
          adminFeeRate: 1800,
          reserveFundRate: 200,
        },
        {
          id: id(),
          assetKind: "real_estate",
          validFrom: "2026-12-01",
          maxMonths: 200,
          commissionRate: 100,
          adminFeeRate: 2000,
          reserveFundRate: 200,
        },
      ],
    ],
    [
      financing.id,
      [
        {
          id: id(),
          assetKind: "car",
          validFrom: "2026-12-01",
          maxMonths: 60,
          commissionRate: 100,
          monthlyRate: 200,
          upfrontFees: 100000,
          monthlyFees: 5000,
          iofRate: 300,
        },
        {
          id: id(),
          assetKind: "car",
          validFrom: "2099-01-01",
          maxMonths: 60,
          commissionRate: 125,
          monthlyRate: 190,
          upfrontFees: 100000,
          monthlyFees: 5000,
          iofRate: 300,
        },
        {
          id: id(),
          assetKind: "motorcycle",
          validFrom: "2026-12-01",
          maxMonths: 48,
          commissionRate: 100,
          monthlyRate: 250,
          upfrontFees: 50000,
          monthlyFees: 3000,
          iofRate: 300,
        },
      ],
    ],
  ]);

  /** Mesma regra da API: a linha que vale hoje é a mais nova até hoje, para cada bem. */
  function view(partner: AdminPartner): AdminPartner {
    const sorted = [...(rows.get(partner.id) ?? [])].sort(
      (a, b) => a.assetKind.localeCompare(b.assetKind) || b.validFrom.localeCompare(a.validFrom),
    );
    const current = new Map<string, string>();
    for (const row of sorted)
      if (!current.has(row.assetKind) && row.validFrom <= today())
        current.set(row.assetKind, row.id);
    return {
      ...partner,
      terms: sorted.map((row) => ({
        adminFeeRate: null,
        reserveFundRate: null,
        monthlyRate: null,
        upfrontFees: null,
        monthlyFees: null,
        iofRate: null,
        ...row,
        current: current.get(row.assetKind) === row.id,
      })),
    };
  }

  const paths = {
    consortium: ["consortium", "consortium_bid"],
    financing: ["financing_price", "financing_sac"],
  };
  const statuses: LeadStatus[] = [
    "sent",
    "in_conversation",
    "contracted",
    "gave_up",
    "sent",
    "failed",
  ];
  const leads: (AdminLead & { blocked?: boolean })[] = Array.from({ length: 26 }, (_, n) => 25 - n)
    // Do mais antigo para o mais novo, para o código (como o UUID v7) crescer com a data.
    .map((index) => {
      const status = index === 0 ? "sending" : statuses[index % statuses.length]!;
      const partner = index % 2 === 0 ? consortium : financing;
      const created = new Date(Date.UTC(2026, 11, 18, 15, 0) - index * 3_600_000).toISOString();
      const sent = status === "sending" || status === "failed" ? null : created;
      return {
        id: id(),
        partner: { id: partner.id, name: partner.name },
        path: paths[partner.kind][Math.floor(index / 2) % 2]!,
        status,
        revoked: index === 5,
        createdAt: created,
        sentAt: sent,
        closedAt: status === "contracted" || status === "gave_up" || index === 5 ? created : null,
      };
    });
  // O pedido encerrado mais novo tem outro aberto com o mesmo parceiro: reabrir é recusado.
  const blocked = [...leads].reverse().find((lead) => lead.closedAt !== null && !lead.revoked);
  if (blocked) blocked.blocked = true;

  /** Tira a marca interna do exemplo antes de devolver. */
  const plain = (lead: AdminLead & { blocked?: boolean }): AdminLead => ({
    id: lead.id,
    partner: { ...lead.partner },
    path: lead.path,
    status: lead.status,
    revoked: lead.revoked,
    createdAt: lead.createdAt,
    sentAt: lead.sentAt,
    closedAt: lead.closedAt,
  });
  const serverDown = (name: string | undefined) => name?.trim().toLowerCase().startsWith("erro");
  const network = () => fail("network_error", unexpected);

  return {
    async listLeads(filter) {
      const matching = leads
        .filter((lead) => !filter.status || lead.status === filter.status)
        .filter((lead) => !filter.partnerId || lead.partner.id === filter.partnerId)
        .filter((lead) => !filter.cursor || lead.id < filter.cursor)
        .sort((a, b) => b.id.localeCompare(a.id));
      const page = matching.slice(0, leadsPage).map(plain);
      return {
        ok: true,
        items: page,
        nextCursor: matching.length > leadsPage ? page.at(-1)!.id : null,
      };
    },
    async changeLeadStatus(leadId, status) {
      const lead = leads.find((item) => item.id === leadId);
      if (!lead) return fail("not_found", "Pedido não encontrado.");
      if (lead.sentAt === null)
        return fail(
          "lead_not_sent",
          "Esse pedido ainda não chegou ao parceiro. O estado não muda.",
        );
      const closing = status === "contracted" || status === "gave_up";
      if (lead.status !== status) {
        if (!closing && lead.closedAt !== null && lead.blocked) {
          return fail(
            "lead_other_open",
            "A pessoa já tem outro pedido aberto com esse parceiro. Este não pode ser reaberto.",
          );
        }
        lead.status = status;
        lead.closedAt = closing || lead.revoked ? (lead.closedAt ?? now().toISOString()) : null;
      }
      return { ok: true, lead: plain(lead) };
    },
    async listPartners() {
      return { ok: true, items: partners.map(view) };
    },
    async createPartner(input) {
      if (serverDown(input.name)) return network();
      if (partners.some((partner) => partner.key === input.key))
        return fail("partner_key_taken", "Já existe um parceiro com essa chave. Use outra.");
      if (
        new Set(input.terms.map((t) => `${t.assetKind} ${t.validFrom}`)).size !== input.terms.length
      )
        return fail("repeated_terms", "O parceiro tem duas taxas para o mesmo bem na mesma data.");
      if (input.fictitious && input.contactEmail && !isTestEmail(input.contactEmail)) {
        return fail(
          "real_email_in_fictitious",
          "Parceiro fictício só aceita e-mail de teste, de domínio reservado (ex.: contato@parceiro.test).",
        );
      }
      const partner: AdminPartner = {
        id: id(),
        key: input.key,
        kind: input.kind,
        name: input.name,
        fictitious: input.fictitious,
        contactEmail: input.contactEmail ? mask(input.contactEmail) : null,
        active: true,
        updatedAt: now().toISOString(),
        terms: [],
      };
      partners.push(partner);
      rows.set(
        partner.id,
        input.terms.map((terms) => ({ ...terms, id: id() })),
      );
      return { ok: true, partner: view(partner) };
    },
    async updatePartner(partnerId, change) {
      const partner = partners.find((item) => item.id === partnerId);
      if (!partner) return fail("not_found", "Parceiro não encontrado.");
      if (serverDown(change.name)) return network();
      if (partner.fictitious && change.contactEmail && !isTestEmail(change.contactEmail)) {
        return fail(
          "real_email_in_fictitious",
          "Parceiro fictício só aceita e-mail de teste, de domínio reservado (ex.: contato@parceiro.test).",
        );
      }
      if (change.name !== undefined) partner.name = change.name;
      if (change.contactEmail !== undefined)
        partner.contactEmail = change.contactEmail === null ? null : mask(change.contactEmail);
      if (change.active !== undefined) partner.active = change.active;
      partner.updatedAt = now().toISOString();
      return { ok: true, partner: view(partner) };
    },
    async saveTerms(partnerId, terms) {
      const partner = partners.find((item) => item.id === partnerId);
      if (!partner) return fail("not_found", "Parceiro não encontrado.");
      if ("adminFeeRate" in terms !== (partner.kind === "consortium"))
        return fail(
          "terms_kind_mismatch",
          "Essas taxas são de outro tipo de parceiro (consórcio ou financiamento).",
        );
      const list = rows.get(partner.id) ?? [];
      const sameAsset = list.filter((row) => row.assetKind === terms.assetKind);
      const same = sameAsset.find((row) => row.validFrom === terms.validFrom);
      const values = (row: object) =>
        JSON.stringify(
          Object.entries(row)
            .filter(([key]) => key !== "id")
            .sort(),
        );
      if (same && values(same) === values(terms))
        return { ok: true, partner: view(partner), created: false };
      // Mesma regra da carga: linha que já vale não muda, e data passada só entra quando o bem não tinha taxa.
      const rewritesPast = same
        ? terms.validFrom <= today()
        : terms.validFrom < today() && sameAsset.length > 0;
      if (rewritesPast) {
        return fail(
          "terms_already_valid",
          "Essa taxa já está valendo ou começaria no passado. Para mudar, cadastre uma nova a partir de hoje.",
        );
      }
      if (same) Object.assign(same, terms);
      else list.push({ ...terms, id: id() });
      rows.set(partner.id, list);
      return { ok: true, partner: view(partner), created: !same };
    },
  };
}

let mock: PartnersClient | null = null;

/** Um só cliente de exemplo por aba, para as duas telas verem os mesmos dados até recarregar. */
export function partnersClient(): PartnersClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  if (useApi) return httpPartnersClient;
  mock ??= createMockPartnersClient();
  return mock;
}
