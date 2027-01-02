import { z } from "zod";
import { MAX_INPUT_CENTS } from "./primitives.js";

// Contrato do diagnóstico (M2-14, RF-DIA-09), usado pela API, pelo Swagger e pela web (RNF-API-07).

export const DIAGNOSIS_LIMITS = { incomes: 10, fixedExpenses: 40, debts: 20 } as const;
export const MAX_DIAGNOSIS_DESCRIPTION = 140;
export const MAX_REMAINING_INSTALLMENTS = 600;
/** Juros ao mês em pontos-base: 1.000%. */
export const MAX_DEBT_MONTHLY_RATE = 100_000;

const Amount = z.int().min(1, "O valor tem que ser maior que zero.").max(MAX_INPUT_CENTS);
const Description = z.string().trim().min(1).max(MAX_DIAGNOSIS_DESCRIPTION);

/** Renda ou gasto fixo do mês: vira conta recorrente mensal no dia informado (RF-DIA-02, RF-DIA-03). */
export const DiagnosisMonthlyItem = z.strictObject({
  amount: Amount,
  dayOfMonth: z.int().min(1).max(31),
  categoryId: z.uuid().optional(),
  description: Description.optional(),
});

export const DebtKind = z.enum([
  "payroll_loan",
  "personal_loan",
  "financing",
  "credit_card",
  "overdraft",
  "other",
]);

/** Dívida (RF-DIA-04). Saldo e juros são opcionais: quem não sabe manda `null`, nunca zero. */
export const DiagnosisDebtItem = z.strictObject({
  kind: DebtKind,
  description: Description.optional(),
  monthlyPayment: Amount,
  remainingInstallments: z.int().min(1).max(MAX_REMAINING_INSTALLMENTS),
  remainingPrincipal: z.int().min(0).max(MAX_INPUT_CENTS).nullable(),
  /** Juros ao mês em pontos-base (1% = 100). */
  monthlyRate: z.int().min(0).max(MAX_DEBT_MONTHLY_RATE).nullable(),
});

export const DiagnosisGoal = z.enum(["car", "motorcycle", "home"]);

/**
 * Fim do diagnóstico: ele não guarda nada próprio. Renda e gastos fixos viram contas recorrentes;
 * dívidas viram registros de dívida. Objetivo e duração só vão para o evento de uso (RF-DIA-08).
 */
export const CompleteDiagnosisBody = z
  .strictObject({
    goal: DiagnosisGoal,
    /** Segundos do início do diagnóstico até a conclusão, medidos na tela. */
    durationSeconds: z
      .int()
      .min(0)
      .max(30 * 24 * 60 * 60),
    /** Conta de dinheiro onde a renda e os gastos fixos caem. Obrigatória se houver algum. */
    accountId: z.uuid().optional(),
    incomes: z.array(DiagnosisMonthlyItem).max(DIAGNOSIS_LIMITS.incomes),
    fixedExpenses: z.array(DiagnosisMonthlyItem).max(DIAGNOSIS_LIMITS.fixedExpenses),
    debts: z.array(DiagnosisDebtItem).max(DIAGNOSIS_LIMITS.debts),
  })
  .refine(
    (body) => body.accountId || (body.incomes.length === 0 && body.fixedExpenses.length === 0),
    { message: "Escolha a conta onde a renda e os gastos fixos caem.", path: ["accountId"] },
  );

/** A dívida como ficou guardada. */
export const DiagnosisDebt = z.object({
  id: z.uuid(),
  kind: DebtKind,
  description: z.string().nullable(),
  monthlyPayment: z.int(),
  remainingInstallments: z.int(),
  remainingPrincipal: z.int().nullable(),
  monthlyRate: z.int().nullable(),
  version: z.int().min(1),
});

export const DiagnosisResult = z.object({
  /** Cada uma no formato das recorrentes, que entra neste pacote com a área delas (#387, PR 4). */
  recurrences: z.array(z.object({ id: z.uuid() }).catchall(z.any())),
  debts: z.array(DiagnosisDebt),
});

export type DebtKind = z.infer<typeof DebtKind>;
export type DiagnosisGoal = z.infer<typeof DiagnosisGoal>;
export type DiagnosisMonthlyItemInput = z.infer<typeof DiagnosisMonthlyItem>;
export type DiagnosisDebtItemInput = z.infer<typeof DiagnosisDebtItem>;
export type CompleteDiagnosisInput = z.infer<typeof CompleteDiagnosisBody>;
export type DiagnosisDebtView = z.infer<typeof DiagnosisDebt>;
