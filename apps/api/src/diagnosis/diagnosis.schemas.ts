import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { DIAGNOSIS_TEXTS as T } from "./diagnosis.texts";

const Amount = z.int().min(1, T.amountPositive).max(999_999_999_999);
const Description = z.string().trim().min(1).max(140);

/** Renda ou gasto fixo do mês: vira conta recorrente mensal no dia informado (RF-DIA-02, RF-DIA-03). */
const MonthlyItem = z.strictObject({
  amount: Amount,
  dayOfMonth: z.int().min(1).max(31),
  categoryId: z.uuid().optional(),
  description: Description.optional(),
});

export const debtKinds = [
  "payroll_loan",
  "personal_loan",
  "financing",
  "credit_card",
  "overdraft",
  "other",
] as const;

/** Dívida (RF-DIA-04). Saldo e juros são opcionais: quem não sabe manda `null`, nunca zero. */
const DebtItem = z.strictObject({
  kind: z.enum(debtKinds),
  description: Description.optional(),
  monthlyPayment: Amount,
  remainingInstallments: z.int().min(1).max(600),
  remainingPrincipal: z.int().min(0).max(999_999_999_999).nullable(),
  /** Juros ao mês em pontos-base (1% = 100). */
  monthlyRate: z.int().min(0).max(100_000).nullable(),
});

/**
 * Fim do diagnóstico (M2-14, RF-DIA-09): o diagnóstico não guarda nada próprio. Renda e gastos fixos
 * viram contas recorrentes; dívidas viram registros de dívida. Objetivo e duração só vão para o evento
 * de uso (RF-DIA-08).
 */
export const CompleteDiagnosisBody = z
  .strictObject({
    goal: z.enum(["car", "motorcycle", "home"]),
    /** Segundos do início do diagnóstico até a conclusão, medidos na tela. */
    durationSeconds: z
      .int()
      .min(0)
      .max(30 * 24 * 60 * 60),
    /** Conta de dinheiro onde a renda e os gastos fixos caem. Obrigatória se houver algum. */
    accountId: z.uuid().optional(),
    incomes: z.array(MonthlyItem).max(10),
    fixedExpenses: z.array(MonthlyItem).max(40),
    debts: z.array(DebtItem).max(20),
  })
  .refine(
    (body) => body.accountId || (body.incomes.length === 0 && body.fixedExpenses.length === 0),
    {
      message: T.accountRequired,
      path: ["accountId"],
    },
  );

export class CompleteDiagnosisDto extends createZodDto(CompleteDiagnosisBody) {}

export interface DebtView {
  id: string;
  kind: (typeof debtKinds)[number];
  description: string | null;
  monthlyPayment: number;
  remainingInstallments: number;
  remainingPrincipal: number | null;
  monthlyRate: number | null;
  version: number;
}
