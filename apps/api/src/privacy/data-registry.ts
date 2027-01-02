import type { Prisma } from "../generated/prisma/client";

/**
 * Onde cada tabela entra na exportação e na exclusão da conta (RNF-SEG-07, combinado do M0).
 * É um `Record` de todos os modelos do Prisma: **tabela nova que não entra aqui não compila**, então
 * cada área registra a sua no mesmo PR que cria a tabela. O teste `privacy.test.ts` confere também que
 * toda tabela exportável aparece no arquivo exportado.
 *
 * - `export`: `user` (linhas da pessoa), `space` (linhas dos espaços dela) ou `none` (com o motivo).
 * - `erase`: como some quando a conta é apagada. `user` e `space` vão em cascata (do usuário ou do
 *   espaço que só tem a pessoa como membro); `email` apaga pelo índice cego do e-mail; `kept` fica,
 *   com o motivo (sem dado da pessoa ou obrigação de guardar).
 */
export type ExportScope = "user" | "space" | "none";
export type EraseRule = "user" | "space" | "email" | "kept";

export interface TablePolicy {
  export: ExportScope;
  erase: EraseRule;
  /** Por que fica de fora da exportação ou não é apagada. */
  note?: string;
}

export const DATA_REGISTRY: Record<Prisma.ModelName, TablePolicy> = {
  User: { export: "user", erase: "user" },
  Consent: { export: "user", erase: "user" },
  Session: { export: "user", erase: "user" },
  RefreshToken: { export: "none", erase: "user", note: "só o hash do token" },
  LoginCode: { export: "none", erase: "email", note: "só hashes, vale 10 minutos" },
  EmailChange: { export: "user", erase: "user" },
  IdentityConfirmation: { export: "none", erase: "user", note: "só o hash do código" },
  IdempotencyKey: {
    export: "none",
    erase: "user",
    note: "cópia técnica de uma resposta, vence em 24 horas",
  },
  LessonCompletion: { export: "user", erase: "user" },
  Admin: {
    export: "none",
    erase: "user",
    note: "papel interno de quem cuida do Rumo; o segredo do segundo fator não sai do banco",
  },
  AdminSession: { export: "none", erase: "user", note: "só o hash do token do painel" },
  SecurityEvent: {
    export: "user",
    erase: "kept",
    note: "log de auditoria guardado por no mínimo 6 meses (RNF-SEG-38), sem dado pessoal",
  },
  Space: { export: "space", erase: "space" },
  SpaceMember: { export: "user", erase: "user" },
  Account: { export: "space", erase: "space" },
  CardSettings: { export: "space", erase: "space" },
  Invoice: { export: "space", erase: "space" },
  Category: { export: "space", erase: "space" },
  Entry: { export: "space", erase: "space" },
  Movement: { export: "space", erase: "space" },
  EntryCategory: { export: "space", erase: "space" },
  Tag: { export: "space", erase: "space" },
  EntryTag: { export: "space", erase: "space" },
  Store: { export: "space", erase: "space" },
  EntryItem: { export: "space", erase: "space" },
  InstallmentPurchase: { export: "space", erase: "space" },
  Recurrence: { export: "space", erase: "space" },
  Budget: { export: "space", erase: "space" },
  BudgetLimit: { export: "space", erase: "space" },
  Debt: { export: "space", erase: "space" },
  Goal: { export: "space", erase: "space" },
  GoalContribution: { export: "space", erase: "space" },
  AuditLog: { export: "space", erase: "space" },
  StatementImport: { export: "space", erase: "space" },
  ImportedItem: { export: "space", erase: "space" },
  CategoryRule: { export: "space", erase: "space" },
  SubscriptionDismissal: { export: "space", erase: "space" },
  Plan: { export: "space", erase: "space" },
  // Os lembretes são de cada pessoa, mesmo num espaço dividido: sai só o da pessoa.
  BillReminder: { export: "user", erase: "user" },
  GoalReminder: { export: "user", erase: "user" },
  ReminderPreference: { export: "user", erase: "user" },
  ReminderFailure: { export: "user", erase: "user" },
  MonthClosing: { export: "space", erase: "space" },
  UsageEvent: { export: "none", erase: "kept", note: "sem ligação com a pessoa (não há id)" },
  // Quem recebeu os dados da pessoa e o que foi enviado (RNF-SEG-33).
  PartnerConsent: { export: "user", erase: "user" },
  PartnerLead: { export: "user", erase: "user" },
  AiUserSpendDay: { export: "user", erase: "user" },
  // As conversas com o assistente são da pessoa, não do espaço; o texto sai decifrado.
  AiConversation: { export: "user", erase: "user" },
  AiMessage: { export: "user", erase: "user" },
  AiMessageDay: { export: "user", erase: "user" },
  PremiumInterest: { export: "user", erase: "user" },
  ActivityMark: { export: "user", erase: "user" },
  AiSpendDay: {
    export: "none",
    erase: "kept",
    note: "soma do dia de todo mundo, sem id de pessoa",
  },
  Partner: { export: "none", erase: "kept", note: "cadastro interno de empresas" },
  PartnerTerms: { export: "none", erase: "kept", note: "cadastro interno de empresas" },
};
