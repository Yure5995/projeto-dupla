import "reflect-metadata";

import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FieldCipher, normalizeEmail } from "../src/common/crypto/field-cipher";
import { DatabaseModule } from "../src/database/database.module";
import { PrismaService } from "../src/database/prisma.service";

// Modelo de dados do controle (M2-01): o banco aceita o formato certo e recusa o errado,
// mesmo se a API errar. As regras de negócio completas ficam nos serviços (M2-03 em diante).

let prisma: PrismaService;
let cipher: FieldCipher;
let close: () => Promise<void>;
let counter = 0;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [DatabaseModule] }).compile();
  prisma = moduleRef.get(PrismaService);
  cipher = moduleRef.get(FieldCipher);
  close = () => moduleRef.close();
});

afterAll(async () => {
  await close();
});

const day = (value: string) => new Date(`${value}T00:00:00Z`);

/** Pessoa com o seu espaço, uma conta corrente e um cartão. */
async function setup() {
  const email = normalizeEmail(`controle${++counter}-${Date.now()}@exemplo.com`);
  const user = await prisma.user.create({
    data: {
      emailCiphertext: cipher.encrypt(email, "users.email"),
      emailHash: cipher.blindIndex(email, "users.email"),
    },
  });
  const space = await prisma.space.create({
    data: { members: { create: { userId: user.id, role: "owner" } } },
  });
  const checking = await prisma.account.create({
    data: { spaceId: space.id, kind: "checking", name: "Conta corrente" },
  });
  const card = await prisma.account.create({
    data: {
      spaceId: space.id,
      kind: "credit_card",
      name: "Cartão",
      card: { create: { creditLimit: 500_000n, closingDay: 3, dueDay: 10 } },
    },
  });
  return { user, space, checking, card };
}

describe("modelo do controle (M2-01)", () => {
  it("guarda transferência como dois movimentos que somam zero, e o saldo sai da soma", async () => {
    const { space, checking, card } = await setup();
    const invoice = await prisma.invoice.create({
      data: {
        cardAccountId: card.id,
        referenceMonth: "2027-03",
        opensOn: day("2027-02-03"),
        closesOn: day("2027-03-02"),
        dueOn: day("2027-03-10"),
      },
    });
    await prisma.entry.create({
      data: {
        spaceId: space.id,
        kind: "opening",
        date: day("2027-03-01"),
        movements: {
          create: { accountId: checking.id, amount: 100_000n, cashDate: day("2027-03-01") },
        },
      },
    });
    // Pagamento de fatura = transferência da conta para o cartão (RNF-DAD-01).
    await prisma.entry.create({
      data: {
        spaceId: space.id,
        kind: "transfer",
        date: day("2027-03-10"),
        movements: {
          create: [
            { accountId: checking.id, amount: -30_000n, cashDate: day("2027-03-10") },
            {
              accountId: card.id,
              amount: 30_000n,
              cashDate: day("2027-03-10"),
              invoiceId: invoice.id,
            },
          ],
        },
      },
    });

    const sum = await prisma.movement.aggregate({
      where: { accountId: checking.id, entry: { paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    expect(sum._sum.amount).toBe(70_000n);
    const all = await prisma.movement.aggregate({
      where: { entry: { spaceId: space.id } },
      _sum: { amount: true },
    });
    expect(all._sum.amount).toBe(100_000n);
  });

  it("guarda centavos acima do inteiro de 32 bits sem perder nada (RNF-DAD-04)", async () => {
    const { space, checking } = await setup();
    const big = 9_007_199_254_740_991n;
    const entry = await prisma.entry.create({
      data: {
        spaceId: space.id,
        kind: "opening",
        date: day("2027-01-01"),
        movements: { create: { accountId: checking.id, amount: big, cashDate: day("2027-01-01") } },
      },
      include: { movements: true },
    });
    expect(entry.movements[0]!.amount).toBe(big);
  });

  it("recusa movimento zero, dia de cartão fora de 1 a 31 e mês de fatura inválido", async () => {
    const { space, checking, card } = await setup();
    await expect(
      prisma.entry.create({
        data: {
          spaceId: space.id,
          kind: "expense",
          date: day("2027-03-01"),
          movements: {
            create: { accountId: checking.id, amount: 0n, cashDate: day("2027-03-01") },
          },
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.cardSettings.update({ where: { accountId: card.id }, data: { closingDay: 32 } }),
    ).rejects.toThrow();
    await expect(
      prisma.invoice.create({
        data: {
          cardAccountId: card.id,
          referenceMonth: "2027-13",
          opensOn: day("2027-12-03"),
          closesOn: day("2028-01-02"),
          dueOn: day("2028-01-10"),
        },
      }),
    ).rejects.toThrow();
  });

  it("não gera a mesma ocorrência de recorrência duas vezes (RNF-DAD-08)", async () => {
    const { space, checking } = await setup();
    const rent = await prisma.recurrence.create({
      data: {
        spaceId: space.id,
        kind: "expense",
        accountId: checking.id,
        amount: 150_000n,
        description: "Aluguel",
        frequency: "monthly",
        startDate: day("2027-01-05"),
      },
    });
    const occurrence = (date: string) =>
      prisma.entry.create({
        data: {
          spaceId: space.id,
          kind: "expense",
          date: day(date),
          paid: false,
          recurrenceId: rent.id,
          occurrenceDate: day(date),
          movements: {
            create: { accountId: checking.id, amount: -150_000n, cashDate: day(date) },
          },
        },
      });
    await occurrence("2027-02-05");
    await expect(occurrence("2027-02-05")).rejects.toThrow();
    // Recorrência é só entrada ou gasto.
    await expect(
      prisma.recurrence.update({ where: { id: rent.id }, data: { kind: "transfer" } }),
    ).rejects.toThrow();
  });

  it("não deixa apagar conta com movimento: arquiva (RF-CTA-05)", async () => {
    const { space, checking } = await setup();
    await prisma.entry.create({
      data: {
        spaceId: space.id,
        kind: "income",
        date: day("2027-03-05"),
        movements: {
          create: { accountId: checking.id, amount: 320_000n, cashDate: day("2027-03-05") },
        },
      },
    });
    await expect(prisma.account.delete({ where: { id: checking.id } })).rejects.toThrow();
  });

  it("apagar o espaço, na ordem certa, apaga todos os dados do controle (LGPD, RF-CON-08)", async () => {
    const { user, space, checking } = await setup();
    await prisma.entry.create({
      data: {
        spaceId: space.id,
        kind: "income",
        date: day("2027-03-05"),
        movements: {
          create: { accountId: checking.id, amount: 320_000n, cashDate: day("2027-03-05") },
        },
      },
    });
    await prisma.idempotencyKey.create({
      data: {
        userId: user.id,
        key: "k1",
        method: "POST",
        path: "/v1/entries",
        requestHash: Buffer.from("x"),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    // Mesmo com tudo ligado ao espaço, o banco não deixa apagar a conta antes dos lançamentos.
    await expect(prisma.space.delete({ where: { id: space.id } })).rejects.toThrow();
    // A ordem certa, numa transação (o "apagar minha conta" do RF-CON-08 vai fazer assim).
    await prisma.$transaction([
      prisma.entry.deleteMany({ where: { spaceId: space.id } }),
      prisma.recurrence.deleteMany({ where: { spaceId: space.id } }),
      prisma.installmentPurchase.deleteMany({ where: { spaceId: space.id } }),
      prisma.space.delete({ where: { id: space.id } }),
    ]);
    expect(await prisma.account.count({ where: { spaceId: space.id } })).toBe(0);
    expect(await prisma.entry.count({ where: { spaceId: space.id } })).toBe(0);
    expect(await prisma.movement.count({ where: { accountId: checking.id } })).toBe(0);

    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.idempotencyKey.count({ where: { userId: user.id } })).toBe(0);
  });
});
