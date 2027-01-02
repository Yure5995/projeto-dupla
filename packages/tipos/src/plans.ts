import { z } from "zod";
import { consortiumBidModeSchema } from "./consortium.js";
import { GoalKind } from "./goals.js";
import { basisPointsSchema, MAX_INPUT_CENTS, moneyCentsSchema } from "./primitives.js";

// Contrato do comparador e do plano escolhido (RF-CMP-03 a 08), usado pela API, pelo Swagger e pela web
// (RNF-API-07). As contas são do motor, que depende deste pacote: os formatos do resultado ficam aqui e o
// `typecheck` da API confere que batem com os do motor.

/** Maior rendimento ao mês que a pessoa pode pôr na simulação: 3%, em pontos-base. */
export const MAX_SAVINGS_MONTHLY_RATE = 300;
/** Maior prazo aceito. Igual ao `maxFinancingMonths` do motor (um teste da API confere). */
export const MAX_TERM_MONTHS = 600;

/** Centavos. */
const Cents = z.int().min(0).max(MAX_INPUT_CENTS);

/**
 * Premissas que a pessoa pode trocar e recalcular na hora (RF-CMP-07). Tudo opcional: sem nada, o
 * comparador usa o que está guardado como entrada, o prazo máximo de cada parceiro e nenhum lance.
 */
export const CompareBody = z.strictObject({
  /** Entrada do financiamento. Sem ela, entra tudo o que já está guardado para a meta. */
  downPayment: Cents.optional(),
  /** Prazo do consórcio e do financiamento, em meses. Limitado ao máximo de cada parceiro. */
  termMonths: z.int().min(1).max(MAX_TERM_MONTHS).optional(),
  /** Lance no consórcio. Com lance, aparecem os dois: com e sem. */
  bid: z
    .strictObject({
      contemplationMonth: z.int().min(1),
      ownFunds: Cents,
      embedded: Cents.default(0),
      mode: consortiumBidModeSchema.default("reduce_installment"),
    })
    .refine((bid) => bid.ownFunds + bid.embedded > 0, {
      message: "O lance precisa de algum valor.",
      path: ["ownFunds"],
    })
    .optional(),
  /** Rendimento ao mês de "juntar", em pontos-base. */
  savingsRate: z.int().min(0).max(MAX_SAVINGS_MONTHLY_RATE).optional(),
});

export const PlanPath = z.enum([
  "savings",
  "consortium",
  "consortium_bid",
  "financing_price",
  "financing_sac",
]);

/**
 * Escolher um caminho (RF-CMP-08). A API refaz a conta com as mesmas premissas e guarda o que o motor
 * devolver: os números nunca vêm do aparelho.
 */
export const ChoosePlanBody = z.strictObject({
  path: PlanPath,
  /** Parceiro da opção. Fica de fora (ou nulo) em "juntar". */
  partnerId: z.uuid().nullable().optional(),
  /** As mesmas premissas mandadas ao comparador. */
  inputs: CompareBody.default({}),
});

/** Parceiro que oferece a opção. */
export const PlanPartner = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Parceiro de teste, com valores inventados (só fora de produção). */
  fictitious: z.boolean(),
});

/** A maior parcela do caminho e se ela cabe na sobra do mês. */
export const PlanFit = z.object({
  highestPayment: moneyCentsSchema.nullable(),
  fits: z.boolean().nullable(),
  /** Sobra menos a maior parcela: negativo é quanto falta por mês. */
  margin: moneyCentsSchema.nullable(),
});

/** Comissão do Rumo na opção (RF-CMP-05). Nunca muda a ordem (RF-CMP-04). */
export const PlanCommission = z.object({
  /** Pontos-base sobre a carta (consórcio) ou o valor financiado (financiamento). */
  rate: basisPointsSchema,
  amount: moneyCentsSchema,
});

/** Taxas usadas na conta da opção (RF-CMP-06). Só vêm as do tipo do caminho. */
export const PlanAssumptions = z.object({
  /** Prazo usado, em meses. */
  termMonths: z.int().nullable(),
  /** O prazo pedido passou do máximo do parceiro e foi limitado. */
  termLimited: z.boolean(),
  /** Data a partir da qual valem as taxas do parceiro. */
  validFrom: z.string().nullable(),
  adminFeeRate: basisPointsSchema.nullable(),
  reserveFundRate: basisPointsSchema.nullable(),
  monthlyRate: basisPointsSchema.nullable(),
  upfrontFees: moneyCentsSchema.nullable(),
  monthlyFees: moneyCentsSchema.nullable(),
  iofRate: basisPointsSchema.nullable(),
  /** Financiamento: entrada usada. */
  downPayment: moneyCentsSchema.nullable(),
});

export const PlanOption = z.object({
  path: PlanPath,
  /** `false` só em juntar, quando o depósito não chega ao valor do bem em 600 meses. */
  reachable: z.boolean(),
  firstPayment: moneyCentsSchema.nullable(),
  lastPayment: moneyCentsSchema.nullable(),
  /** Meses pagando (ou guardando). */
  termMonths: z.int().nullable(),
  /** Em quantos meses a pessoa tem o bem: 0 é na hora; nulo é por sorteio ou nunca. */
  monthsToAsset: z.int().nullable(),
  /** Dinheiro de uma vez: o guardado, a entrada, as tarifas e o IOF, o lance livre, o complemento. */
  lumpSum: moneyCentsSchema.nullable(),
  totalCost: moneyCentsSchema.nullable(),
  /** Custo total menos o valor do bem. Negativo: paga menos que o bem. */
  extraCost: moneyCentsSchema.nullable(),
  /** CET do financiamento, em pontos-base. Nulo nos outros caminhos. */
  effectiveRate: z.object({ monthly: basisPointsSchema, yearly: basisPointsSchema }).nullable(),
  /** Nulo em "juntar". */
  partner: PlanPartner.nullable(),
  fit: PlanFit,
  commission: PlanCommission.nullable(),
  assumptions: PlanAssumptions,
});

/** Quanto sobra por mês para a meta (M4-02), com os meses usados na média. */
export const PlanSurplus = z.object({
  months: z.array(z.string()),
  averageSurplus: moneyCentsSchema,
  /** Quanto as recorrentes mudam a média. */
  recurringChange: moneyCentsSchema,
  /** Média mais a correção. Negativo quando o mês fecha no vermelho. */
  available: moneyCentsSchema,
});

/** A meta do jeito que entrou na conta. */
export const PlanGoal = z.object({
  id: z.uuid(),
  kind: GoalKind,
  target: moneyCentsSchema,
  saved: moneyCentsSchema,
  desiredMonth: z.string(),
});

export const Comparison = z.object({
  /** Dia da conta, em São Paulo (RF-CMP-06). */
  today: z.string(),
  motorVersion: z.string(),
  goal: PlanGoal,
  surplus: PlanSurplus,
  /** Premissas gerais. As de cada parceiro vêm em cada opção. */
  assumptions: z.object({
    savingsMonthlyRate: basisPointsSchema,
    savingsMonthlyDeposit: moneyCentsSchema,
  }),
  /** Do menor custo total para o maior; os que não chegam ao bem no fim (RF-CMP-04). */
  options: z.array(PlanOption),
});

/** Plano escolhido (RF-CMP-08): a opção como saiu do comparador na hora, com as premissas usadas. */
export const Plan = z.object({
  id: z.uuid(),
  path: PlanPath,
  chosenAt: z.string(),
  /** Versão do motor que fez a conta (RNF-MOT-06). */
  motorVersion: z.string(),
  /** Premissas que a pessoa mandou ao comparador. */
  inputs: CompareBody,
  /** Dia da conta, a meta e a sobra daquele dia. */
  today: z.string(),
  goal: PlanGoal,
  surplusAvailable: moneyCentsSchema,
  option: PlanOption,
});

/** `GET /v1/plan`: nulo enquanto a pessoa não escolheu. */
export const CurrentPlan = z.object({ plan: Plan.nullable() });
/** `GET /v1/plan/income`: zero sem renda registrada. */
export const MonthlyIncome = z.object({ monthlyIncome: moneyCentsSchema });

export type PlanPath = z.infer<typeof PlanPath>;
/** `Input` e `View`: como a API trata. `Json`: como vai e vem pelo HTTP, para a web. */
export type CompareInput = z.infer<typeof CompareBody>;
export type CompareJson = z.input<typeof CompareBody>;
export type ChoosePlanInput = z.infer<typeof ChoosePlanBody>;
export type ChoosePlanJson = z.input<typeof ChoosePlanBody>;
export type PlanPartnerView = z.infer<typeof PlanPartner>;
export type PlanCommissionView = z.infer<typeof PlanCommission>;
export type PlanAssumptionsView = z.infer<typeof PlanAssumptions>;
export type PlanAssumptionsJson = z.input<typeof PlanAssumptions>;
export type PlanOptionView = z.infer<typeof PlanOption>;
export type PlanOptionJson = z.input<typeof PlanOption>;
export type ComparisonView = z.infer<typeof Comparison>;
export type ComparisonJson = z.input<typeof Comparison>;
export type PlanView = z.infer<typeof Plan>;
export type PlanJson = z.input<typeof Plan>;
