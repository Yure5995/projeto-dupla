import type { BasisPoints, CivilDate, Entry, MoneyCents, RecurrenceRule } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { comparePaths, fitPaths, monthlySurplus } from "../src/index.js";
import type { PathOption, SurplusRecurrence } from "../src/index.js";

// Sobra do mês para a meta e se a parcela cabe (M4-02, RF-CMP-03).

const c = (value: number) => value as MoneyCents;
const d = (value: string) => value as CivilDate;
const bp = (value: number) => value as BasisPoints;

const income = (date: string, amount: number): Entry => ({
  kind: "income",
  date: d(date),
  paid: true,
  movements: [{ accountId: "banco", amount: c(amount) }],
});
const expense = (date: string, amount: number, paid = true): Entry => ({
  kind: "expense",
  date: d(date),
  paid,
  movements: [{ accountId: "banco", amount: c(-amount) }],
});

/** Setembro sobra R$ 2.000, outubro R$ 1.500 e novembro R$ 1.000: média de R$ 1.500. */
const history: Entry[] = [
  income("2026-08-05", 900_000), // antes dos 3 meses: fora da média
  income("2026-09-05", 500_000),
  expense("2026-09-10", 300_000),
  income("2026-10-05", 500_000),
  expense("2026-10-10", 350_000),
  {
    kind: "transfer",
    date: d("2026-10-20"),
    paid: true,
    movements: [
      { accountId: "banco", amount: c(-50_000) },
      { accountId: "poupanca", amount: c(50_000) },
    ],
  },
  income("2026-11-05", 500_000),
  expense("2026-11-10", 300_000),
  expense("2026-11-28", 100_000, false), // a pagar também entra no retrato do mês
  income("2026-12-05", 999_999), // mês do plano: fora da média
];

const monthly = (startDate: string, extra: Partial<RecurrenceRule> = {}): RecurrenceRule => ({
  frequency: "monthly",
  interval: 1,
  startDate: d(startDate),
  ...extra,
});
/** Sem `generatedFrom`, a recorrente gera desde o começo: todo o passado virou lançamento. */
const recurring = (
  rule: RecurrenceRule,
  amount: number,
  generatedFrom: string = rule.startDate,
): SurplusRecurrence => ({
  rule,
  amount: c(amount),
  generatedFrom: d(generatedFrom),
});

describe("quanto sobra por mês (RF-CMP-03)", () => {
  it("é a média do retrato dos 3 meses antes do mês do plano", () => {
    expect(monthlySurplus({ entries: history, month: "2026-12" })).toEqual({
      months: ["2026-11", "2026-10", "2026-09"],
      averageSurplus: 150_000,
      recurringChange: 0,
      available: 150_000,
    });
  });

  it("vira o ano e conta mês sem nada como zero", () => {
    const result = monthlySurplus({ entries: [income("2026-12-05", 300_000)], month: "2027-01" });
    expect(result.months).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(result.averageSurplus).toBe(100_000);
  });

  it("quem começou há pouco tem a média só dos meses que já acompanha", () => {
    const recent = monthlySurplus({
      entries: history,
      month: "2026-12",
      trackingSince: d("2026-11-10"),
    });
    expect(recent).toMatchObject({ months: ["2026-11"], averageSurplus: 100_000 });

    const brandNew = monthlySurplus({
      entries: history,
      month: "2026-12",
      trackingSince: d("2026-12-01"),
      recurrences: [recurring(monthly("2026-12-05"), 400_000)],
    });
    // Sem meses na média, sobra só o que as recorrentes dizem.
    expect(brandNew).toEqual({
      months: [],
      averageSurplus: 0,
      recurringChange: 400_000,
      available: 400_000,
    });
  });

  it("mês no vermelho deixa a sobra negativa", () => {
    const result = monthlySurplus({
      entries: [income("2026-11-05", 100_000), expense("2026-11-10", 400_000)],
      month: "2026-12",
      trackingSince: d("2026-11-01"),
    });
    expect(result.available).toBe(-300_000);
  });
});

describe("as recorrentes corrigem a média", () => {
  it("o que começou, o que acabou, o anual e o que não mudou", () => {
    const recurrences = [
      // Aluguel novo, a partir de dezembro: ainda não está na média.
      recurring(monthly("2026-12-05"), -120_000),
      // Assinatura cancelada em novembro: está na média (R$ 50 por mês) e não vem mais.
      recurring(monthly("2026-01-10", { endDate: d("2026-11-30") }), -5_000),
      // IPVA anual em março: R$ 2.400 espalhados em 12 meses dá R$ 200 por mês.
      recurring({ frequency: "yearly", interval: 1, startDate: d("2026-03-15") }, -240_000),
      // Salário de sempre: pesa igual antes e depois, não muda nada.
      recurring(monthly("2025-01-05"), 500_000),
    ];
    expect(monthlySurplus({ entries: history, month: "2026-12", recurrences })).toEqual({
      months: ["2026-11", "2026-10", "2026-09"],
      averageSurplus: 150_000,
      recurringChange: -135_000, // -120.000 + 5.000 - 20.000
      available: 15_000,
    });
  });

  it("conta criada agora com começo no passado: o passado não está na média e a conta entra inteira", () => {
    // Aluguel de R$ 2.000 desde janeiro, cadastrado em dezembro: só gera a partir de dezembro (M2-07).
    const rent = recurring(monthly("2026-01-05"), -200_000, "2026-12-01");
    expect(monthlySurplus({ entries: history, month: "2026-12", recurrences: [rent] })).toEqual({
      months: ["2026-11", "2026-10", "2026-09"],
      averageSurplus: 150_000,
      recurringChange: -200_000,
      available: -50_000,
    });

    // Criada em outubro: outubro e novembro estão na média, setembro não.
    const october = recurring(monthly("2026-01-05"), -30_000, "2026-10-01");
    // Média pesou 2 × R$ 300 / 3 = R$ 200; daqui para a frente pesa R$ 300: muda -R$ 100.
    expect(
      monthlySurplus({ entries: history, month: "2026-12", recurrences: [october] })
        .recurringChange,
    ).toBe(-10_000);
  });

  it("semanal tem 53 ocorrências nos próximos 12 meses e arredonda para o centavo", () => {
    const weekly = recurring(
      { frequency: "weekly", interval: 1, startDate: d("2026-12-01") },
      -10_000,
    );
    // 53 × R$ 100 / 12 = R$ 441,666… → R$ 441,67.
    const result = monthlySurplus({ entries: history, month: "2026-12", recurrences: [weekly] });
    expect(result.recurringChange).toBe(-44_167);
    expect(result.available).toBe(150_000 - 44_167);
  });

  it("recusa mês fora do formato e valor de recorrente quebrado", () => {
    expect(() => monthlySurplus({ entries: [], month: "2026-13" })).toThrow(RangeError);
    expect(() =>
      monthlySurplus({
        entries: [],
        month: "2026-12",
        recurrences: [recurring(monthly("2026-12-05"), 10.5)],
      }),
    ).toThrow(RangeError);
  });
});

const option = (path: PathOption["path"], first: number | null, last = first): PathOption => ({
  path,
  reachable: true,
  firstPayment: first === null ? null : c(first),
  lastPayment: last === null ? null : c(last),
  termMonths: 10,
  monthsToAsset: 0,
  lumpSum: c(0),
  totalCost: c(0),
  extraCost: c(0),
  effectiveRate: null,
});

describe("a parcela cabe na sobra?", () => {
  it("olha a maior parcela, que no SAC é a primeira", () => {
    const fits = fitPaths(
      [
        option("savings", 100_000),
        option("financing_sac", 160_000, 110_000),
        option("financing_price", 150_000),
      ],
      c(150_000),
    );
    expect(fits).toEqual([
      { path: "savings", highestPayment: 100_000, fits: true, margin: 50_000 },
      { path: "financing_sac", highestPayment: 160_000, fits: false, margin: -10_000 },
      // Exatamente a sobra: cabe.
      { path: "financing_price", highestPayment: 150_000, fits: true, margin: 0 },
    ]);
  });

  it("no consórcio com lance que reduz a parcela, a maior é a de antes da contemplação", () => {
    const [fit] = fitPaths([option("consortium_bid", 117_000, 90_000)], c(100_000));
    expect(fit).toMatchObject({ highestPayment: 117_000, fits: false, margin: -17_000 });
  });

  it("caminho que não chega ao bem ou sem parcela não diz se cabe", () => {
    const never = { ...option("savings", 100), reachable: false };
    expect(fitPaths([never, option("consortium", null)], c(1_000))).toEqual([
      { path: "savings", highestPayment: null, fits: null, margin: null },
      { path: "consortium", highestPayment: null, fits: null, margin: null },
    ]);
  });

  it("sobra negativa: nada cabe", () => {
    const [fit] = fitPaths([option("savings", 1)], c(-500));
    expect(fit).toMatchObject({ fits: false, margin: -501 });
  });

  it("mantém a ordem do comparador, do menor custo total (RF-CMP-04)", () => {
    const paths = comparePaths({
      assetPrice: c(6_000_000),
      savedAmount: c(1_000_000),
      savings: { monthlyDeposit: c(100_000), monthlyRate: bp(0) },
      financing: { monthlyRate: bp(100), months: 24 },
    });
    const fits = fitPaths(paths, c(150_000));
    expect(fits.map((fit) => fit.path)).toEqual(paths.map((path) => path.path));
    const byPath = Object.fromEntries(fits.map((fit) => [fit.path, fit]));
    expect(byPath.savings?.fits).toBe(true);
    // R$ 50.000 em 24 meses a 1% ao mês: a parcela passa de R$ 2.000, não cabe em R$ 1.500.
    expect(byPath.financing_price?.fits).toBe(false);
    expect(byPath.financing_sac?.fits).toBe(false);
  });

  it("recusa sobra quebrada", () => {
    expect(() => fitPaths([], c(1.5))).toThrow(RangeError);
  });
});
