import { readFileSync } from "node:fs";
import path from "node:path";

import { comparePaths } from "@rumo/motor";
import { basisPointsSchema, consortiumSchema, moneyCentsSchema } from "@rumo/tipos";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { civilDateToDb, dbToCivilDate } from "../src/common/civil-date";
import { PrismaService } from "../src/database/prisma.service";
import { loadPartners } from "../src/partners/load-partners";
import { PARTNER_TEXTS as T } from "../src/partners/partners.texts";

// Carga dos parceiros (M4-11, RF-PAR-04): não duplica, não muda o passado e não leva teste para produção.

const prisma = new PrismaService(process.env.DATABASE_URL!);
const today = "2026-12-18";

beforeEach(async () => {
  await prisma.partner.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const terms = (extra = {}) => ({
  assetKind: "car",
  validFrom: "2026-12-01",
  maxMonths: 80,
  commissionRate: 100,
  adminFeeRate: 1_500,
  reserveFundRate: 200,
  ...extra,
});
const file = (list: object[], extra = {}, fictitious = true) => ({
  fictitious,
  partners: [{ key: "a", kind: "consortium", name: "A", terms: list, ...extra }],
});
const load = (input: unknown, production = false) =>
  loadPartners(prisma, input, { production, today });
const saved = async () =>
  (await prisma.partnerTerms.findMany({ orderBy: { validFrom: "asc" } })).map((t) => [
    dbToCivilDate(t.validFrom),
    t.adminFeeRate,
  ]);

describe("arquivo de teste do repositório", () => {
  const input: unknown = JSON.parse(
    readFileSync(path.resolve(__dirname, "../prisma/data/partners.test.json"), "utf8"),
  );

  it("carrega, pode rodar de novo e não entra em produção", async () => {
    await expect(load(input, true)).rejects.toThrow(T.fictitiousInProduction);
    expect(await prisma.partner.count()).toBe(0);

    expect(await load(input)).toEqual({ partners: 2, created: 6, updated: 0, unchanged: 0 });
    expect(await load(input)).toEqual({ partners: 2, created: 0, updated: 0, unchanged: 6 });
    expect(await prisma.partner.count({ where: { fictitious: true } })).toBe(2);
    expect(await prisma.partnerTerms.count()).toBe(6);
  });

  it("as taxas gravadas servem direto no comparador do motor", async () => {
    await load(input);
    const rows = await prisma.partnerTerms.findMany({ where: { assetKind: "car" } });
    const consortium = rows.find((r) => r.adminFeeRate !== null)!;
    const financing = rows.find((r) => r.monthlyRate !== null)!;
    const price = moneyCentsSchema.parse(5_000_000);
    const options = comparePaths({
      assetPrice: price,
      savedAmount: moneyCentsSchema.parse(1_000_000),
      consortium: {
        plan: consortiumSchema.parse({
          creditAmount: price,
          termMonths: consortium.maxMonths,
          adminFeeRate: consortium.adminFeeRate,
          reserveFundRate: consortium.reserveFundRate,
        }),
      },
      financing: {
        monthlyRate: basisPointsSchema.parse(financing.monthlyRate),
        months: financing.maxMonths,
        costs: {
          upfrontFees: moneyCentsSchema.parse(Number(financing.upfrontFees)),
          monthlyFees: moneyCentsSchema.parse(Number(financing.monthlyFees)),
          iofRate: basisPointsSchema.parse(financing.iofRate),
        },
      },
    });
    expect(options.map((o) => o.path).sort()).toEqual([
      "consortium",
      "financing_price",
      "financing_sac",
    ]);
    // Carta de R$ 50 mil + 15% de administração + 2% de fundo.
    expect(options.find((o) => o.path === "consortium")!.totalCost).toBe(5_850_000);
  });
});

describe("vigência", () => {
  it("taxa nova entra com outra data e a antiga fica guardada", async () => {
    await load(file([terms()]));
    await load(file([terms({ validFrom: today, adminFeeRate: 1_700 })]));
    expect(await saved()).toEqual([
      ["2026-12-01", 1_500],
      [today, 1_700],
    ]);
  });

  it("recusa mudar taxa que já vale ou pôr data passada, e desfaz a carga inteira", async () => {
    await load(file([terms()]));
    const changed = file([
      terms({ validFrom: "2027-01-01" }),
      terms({ adminFeeRate: 1_700 }), // já vale desde 01/12
    ]);
    await expect(load(changed)).rejects.toThrow(T.pastTerms("a", "car", "2026-12-01"));
    await expect(load(file([terms({ validFrom: "2026-12-10" })]))).rejects.toThrow(
      T.pastTerms("a", "car", "2026-12-10"),
    );
    expect(await saved()).toEqual([["2026-12-01", 1_500]]);
  });

  it("taxa que ainda não começou pode ser corrigida", async () => {
    await load(file([terms({ validFrom: "2027-01-01" })]));
    const result = await load(file([terms({ validFrom: "2027-01-01", adminFeeRate: 1_700 })]));
    expect(result).toMatchObject({ created: 0, updated: 1 });
    expect(await saved()).toEqual([["2027-01-01", 1_700]]);
  });
});

describe("parceiro", () => {
  it("arquiva e volta, sem perder as taxas", async () => {
    await load(file([terms()]));
    await load(file([terms()], { active: false, name: "Outro nome" }));
    expect(await prisma.partner.findFirstOrThrow()).toMatchObject({
      name: "Outro nome",
      archivedAt: expect.any(Date) as Date,
    });
    await load(file([terms()]));
    expect((await prisma.partner.findFirstOrThrow()).archivedAt).toBeNull();
    expect(await prisma.partnerTerms.count()).toBe(1);
  });

  it("não troca de tipo nem de fictício para real com a mesma chave", async () => {
    await load(file([terms()]));
    await expect(load(file([terms()], {}, false))).rejects.toThrow(T.kindChanged("a"));
    const financing = {
      assetKind: "car",
      validFrom: "2026-12-01",
      maxMonths: 60,
      commissionRate: 100,
      monthlyRate: 200,
      upfrontFees: 0,
      monthlyFees: 0,
      iofRate: 0,
    };
    await expect(load(file([financing], { kind: "financing" }))).rejects.toThrow(
      T.kindChanged("a"),
    );
  });

  it("recusa arquivo com campo faltando, taxa fora da faixa ou repetido", async () => {
    for (const list of [
      [terms({ adminFeeRate: undefined })],
      [terms({ monthlyRate: 200 })],
      [terms({ commissionRate: 10_001 })],
      [terms({ maxMonths: 241 })],
      [terms(), terms()],
      [],
    ]) {
      await expect(load(file(list))).rejects.toThrow();
    }
    await expect(load({ partners: file([terms()]).partners })).rejects.toThrow();
    expect(await prisma.partner.count()).toBe(0);
  });
});

it("o banco recusa linha com os dois tipos de taxa, incompleta ou fora da faixa", async () => {
  const partner = await prisma.partner.create({
    data: { key: "b", kind: "consortium", name: "B" },
  });
  const data = {
    partnerId: partner.id,
    assetKind: "car" as const,
    validFrom: civilDateToDb(today),
    maxMonths: 80,
    commissionRate: 100,
    adminFeeRate: 1_500,
    reserveFundRate: 200,
  };
  await expect(
    prisma.partnerTerms.create({ data: { ...data, monthlyRate: 200 } }),
  ).rejects.toThrow();
  await expect(
    prisma.partnerTerms.create({ data: { ...data, reserveFundRate: null } }),
  ).rejects.toThrow();
  await expect(
    prisma.partnerTerms.create({ data: { ...data, commissionRate: -1 } }),
  ).rejects.toThrow();
  await prisma.partnerTerms.create({ data });
});
