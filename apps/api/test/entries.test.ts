import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { IdempotencyService } from "../src/common/idempotency.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Lançamentos (M2-04, RF-LAN-01, 02, 07, RNF-DAD-07, 09, 10). "Outro usuário não acessa" fica no
// ownership.test.ts.

interface Entry {
  id: string;
  kind: string;
  date: string;
  amount: number;
  accountId: string;
  movements: { accountId: string; amount: number }[];
  categoryId: string | null;
  description: string | null;
  notes: string | null;
  paid: boolean;
  dueOn: string | null;
  deleted: boolean;
  version: number;
}
interface Category {
  id: string;
  systemKey: string | null;
  kind: string;
  version: number;
  children: Category[];
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Pessoa nova com uma conta corrente (saldo inicial R$ 1.000,00) e as categorias padrão. */
async function setup() {
  const user = await t.signIn("ana");
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Banco", openingBalance: 100_000, openingDate: "2026-11-01" });
  expect(account.status).toBe(201);
  const categories = (await user.get("/v1/categories")).body.items as Category[];
  const cat = (key: string) => {
    const all = categories.flatMap((c) => [c, ...c.children]);
    return all.find((c) => c.systemKey === key)!;
  };
  return { user, accountId: account.body.id as string, cat };
}

const balance = async (user: TestUser, accountId: string) => {
  const res = await user.get("/v1/accounts?includeArchived=true");
  return (res.body.items as { id: string; balance: number }[]).find((a) => a.id === accountId)!
    .balance;
};

const create = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/entries").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Entry;
};

describe("registrar gasto ou entrada (RF-LAN-01)", () => {
  it("gasto vira movimento negativo na conta, com categoria, descrição e observação cifrada", async () => {
    const { user, accountId, cat } = await setup();
    const groceries = cat("groceries");
    const entry = await create(user, {
      kind: "expense",
      amount: 25_990,
      date: "2026-12-10",
      accountId,
      categoryId: groceries.id,
      description: "  Mercado do mês  ",
      notes: "comprei para a festa",
    });
    expect(entry).toMatchObject({
      kind: "expense",
      amount: 25_990,
      date: "2026-12-10",
      accountId,
      movements: [{ accountId, amount: -25_990 }],
      categoryId: groceries.id,
      description: "Mercado do mês",
      notes: "comprei para a festa",
      paid: true,
      dueOn: null,
      deleted: false,
      version: 1,
    });
    expect(await balance(user, accountId)).toBe(74_010);

    const stored = await t.prisma.entry.findUniqueOrThrow({
      where: { id: entry.id },
      include: { categories: true, movements: true },
    });
    expect(Buffer.from(stored.notesCiphertext!).toString("utf8")).not.toContain("festa");
    expect(stored.categories.map((c) => c.amount)).toEqual([25_990n]);
    expect(stored.movements[0]!.cashDate.toISOString().slice(0, 10)).toBe("2026-12-10");

    expect((await user.get(`/v1/entries/${entry.id}`)).body).toEqual(entry);
  });

  it("entrada vira movimento positivo; sem categoria também pode", async () => {
    const { user, accountId } = await setup();
    const entry = await create(user, {
      kind: "income",
      amount: 500_000,
      date: "2026-12-05",
      accountId,
    });
    expect(entry.movements).toEqual([{ accountId, amount: 500_000 }]);
    expect(entry.categoryId).toBeNull();
    expect(await balance(user, accountId)).toBe(600_000);
  });

  it("recusa cartão, conta arquivada, categoria de outro tipo ou oculta, e valor zero", async () => {
    const { user, accountId, cat } = await setup();
    const base = { kind: "expense", amount: 1_000, date: "2026-12-01", accountId };

    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
    const card = await t.prisma.account.create({
      data: { spaceId: member.spaceId, kind: "credit_card", name: "Cartão" },
    });
    const onCard = await user.post("/v1/entries").send({ ...base, accountId: card.id });
    expect(onCard.body.code).toBe("card_needs_invoice");

    const salary = await user.post("/v1/entries").send({ ...base, categoryId: cat("salary").id });
    expect(salary.body.code).toBe("category_kind_mismatch");

    const leisure = cat("leisure");
    await user
      .patch(`/v1/categories/${leisure.id}`)
      .send({ version: leisure.version, hidden: true });
    const hidden = await user.post("/v1/entries").send({ ...base, categoryId: leisure.id });
    expect(hidden.body.code).toBe("category_hidden");

    const zero = await user.post("/v1/entries").send({ ...base, amount: 0 });
    expect(zero.body.code).toBe("validation_failed");
    const transfer = await user.post("/v1/entries").send({ ...base, kind: "transfer" });
    expect(transfer.body.code).toBe("validation_failed");

    const archived = await user
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Velha", openingBalance: 0 });
    await user.patch(`/v1/accounts/${archived.body.id}`).send({ version: 1, archived: true });
    const onArchived = await user
      .post("/v1/entries")
      .send({ ...base, accountId: archived.body.id });
    expect(onArchived.body.code).toBe("account_archived");

    expect(await balance(user, accountId)).toBe(100_000);
  });
});

describe("pago ou a pagar, com vencimento (RF-LAN-07)", () => {
  it("a pagar não entra no saldo e tem caixa no vencimento; ao pagar, entra", async () => {
    const { user, accountId, cat } = await setup();
    const bill = await create(user, {
      kind: "expense",
      amount: 18_000,
      date: "2026-12-01",
      dueOn: "2026-12-20",
      paid: false,
      accountId,
      categoryId: cat("electricity").id,
    });
    expect(bill).toMatchObject({ paid: false, dueOn: "2026-12-20" });
    expect(await balance(user, accountId)).toBe(100_000);
    const pending = await t.prisma.movement.findFirstOrThrow({ where: { entryId: bill.id } });
    expect(pending.cashDate.toISOString().slice(0, 10)).toBe("2026-12-20");

    const paid = await user
      .patch(`/v1/entries/${bill.id}`)
      .send({ version: 1, paid: true, date: "2026-12-18" });
    expect(paid.status).toBe(200);
    expect(paid.body).toMatchObject({ paid: true, date: "2026-12-18", version: 2 });
    expect(await balance(user, accountId)).toBe(82_000);
    const done = await t.prisma.movement.findFirstOrThrow({ where: { entryId: bill.id } });
    expect(done.cashDate.toISOString().slice(0, 10)).toBe("2026-12-18");
  });
});

describe("editar e apagar (RF-LAN-02, RNF-DAD-09, RNF-DAD-10)", () => {
  it("edita valor, conta e categoria; o histórico guarda quem, valor antigo e novo", async () => {
    const { user, accountId, cat } = await setup();
    const other = await user
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Carteira", openingBalance: 10_000 });
    const entry = await create(user, {
      kind: "expense",
      amount: 4_000,
      date: "2026-12-02",
      accountId,
      categoryId: cat("restaurants").id,
      notes: "almoço",
    });

    const edited = await user.patch(`/v1/entries/${entry.id}`).send({
      version: 1,
      amount: 4_500,
      accountId: other.body.id,
      categoryId: cat("delivery").id,
      notes: "almoço com a equipe",
    });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      amount: 4_500,
      accountId: other.body.id,
      movements: [{ accountId: other.body.id, amount: -4_500 }],
      categoryId: cat("delivery").id,
      notes: "almoço com a equipe",
      version: 2,
    });
    expect(await balance(user, accountId)).toBe(100_000);
    expect(await balance(user, other.body.id)).toBe(5_500);

    const log = await t.prisma.auditLog.findMany({
      where: { entityType: "entry", entityId: entry.id },
      orderBy: { createdAt: "asc" },
    });
    expect(log.map((l) => [l.action, l.actorUserId])).toEqual([
      ["create", user.id],
      ["update", user.id],
    ]);
    expect(log[1]!.changes).toEqual({
      amount: [4_000, 4_500],
      accountId: [accountId, other.body.id],
      categoryId: [cat("restaurants").id, cat("delivery").id],
      notes: "changed",
    });
    // A observação nunca vai em texto para o histórico.
    expect(JSON.stringify(log)).not.toContain("almoço");

    const cleared = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: 2, categoryId: null, notes: null });
    expect(cleared.body).toMatchObject({ categoryId: null, notes: null, version: 3 });
    expect(await t.prisma.entryCategory.count({ where: { entryId: entry.id } })).toBe(0);
  });

  it("versão antiga recebe 409 e não sobrescreve; abertura de conta não se edita por aqui", async () => {
    const { user, accountId } = await setup();
    const entry = await create(user, {
      kind: "income",
      amount: 1_000,
      date: "2026-12-01",
      accountId,
    });
    expect(
      (await user.patch(`/v1/entries/${entry.id}`).send({ version: 1, amount: 2_000 })).status,
    ).toBe(200);
    const stale = await user.patch(`/v1/entries/${entry.id}`).send({ version: 1, amount: 3_000 });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    expect((await user.get(`/v1/entries/${entry.id}`)).body.amount).toBe(2_000);

    const opening = await t.prisma.entry.findFirstOrThrow({
      where: { kind: "opening", movements: { some: { accountId } } },
    });
    const notEditable = await user
      .patch(`/v1/entries/${opening.id}`)
      .send({ version: 1, amount: 1 });
    expect(notEditable.body.code).toBe("not_editable");
  });

  it("apagar manda para a lixeira: sai do saldo e da lista, e dá para restaurar", async () => {
    const { user, accountId } = await setup();
    const entry = await create(user, {
      kind: "expense",
      amount: 9_000,
      date: "2026-12-03",
      accountId,
    });
    expect(await balance(user, accountId)).toBe(91_000);

    expect((await user.del(`/v1/entries/${entry.id}`)).status).toBe(204);
    expect(await balance(user, accountId)).toBe(100_000);
    const active = (await user.get("/v1/entries")).body.items as Entry[];
    expect(active.map((e) => e.id)).not.toContain(entry.id);
    const trash = (await user.get("/v1/entries?trash=true")).body.items as Entry[];
    expect(trash).toEqual([expect.objectContaining({ id: entry.id, deleted: true, version: 2 })]);

    expect(
      (await user.patch(`/v1/entries/${entry.id}`).send({ version: 2, amount: 1 })).status,
    ).toBe(404);
    expect((await user.del(`/v1/entries/${entry.id}`)).status).toBe(404);

    const restored = await user.post(`/v1/entries/${entry.id}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ deleted: false, version: 3 });
    expect(await balance(user, accountId)).toBe(91_000);
    expect((await user.post(`/v1/entries/${entry.id}/restore`)).status).toBe(404);

    const actions = await t.prisma.auditLog.findMany({
      where: { entityId: entry.id },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual(["create", "delete", "restore"]);
  });
});

describe("chave de idempotência (RNF-DAD-07)", () => {
  it("clique duplo com a mesma chave devolve o mesmo lançamento e não duplica", async () => {
    const { user, accountId } = await setup();
    const body = { kind: "expense", amount: 3_333, date: "2026-12-04", accountId };
    const first = await user.post("/v1/entries").set("Idempotency-Key", "chave-abc-123").send(body);
    // Mesmo corpo com as chaves em outra ordem conta como o mesmo pedido.
    const second = await user
      .post("/v1/entries")
      .set("Idempotency-Key", "chave-abc-123")
      .send({ accountId, date: "2026-12-04", amount: 3_333, kind: "expense" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body).toEqual(first.body);
    expect(await balance(user, accountId)).toBe(96_667);

    const reused = await user
      .post("/v1/entries")
      .set("Idempotency-Key", "chave-abc-123")
      .send({ ...body, amount: 1 });
    expect(reused.status).toBe(422);
    expect(reused.body.code).toBe("idempotency_key_reused");

    const invalid = await user.post("/v1/entries").set("Idempotency-Key", "curta").send(body);
    expect(invalid.body.code).toBe("invalid_idempotency_key");
  });

  it("se outra tentativa gravou a chave no meio do caminho, repete a resposta dela e não duplica", async () => {
    // O PGlite do teste não roda duas transações de verdade ao mesmo tempo, então a corrida é forçada:
    // a segunda tentativa "não vê" a chave na primeira leitura, tenta gravar e bate no índice único.
    const { user, accountId } = await setup();
    const body = { kind: "expense", amount: 1_500, date: "2026-12-04", accountId };
    const first = await user
      .post("/v1/entries")
      .set("Idempotency-Key", "rede-ruim-0001")
      .send(body);
    const service = t.app.get(IdempotencyService) as unknown as { findValid: () => Promise<null> };
    const race = vi.spyOn(service, "findValid").mockResolvedValueOnce(null);
    const second = await user
      .post("/v1/entries")
      .set("Idempotency-Key", "rede-ruim-0001")
      .send(body);
    expect(race).toHaveBeenCalledTimes(2);
    race.mockRestore();
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body.id).toBe(first.body.id);
    expect(await balance(user, accountId)).toBe(98_500);
  });

  it("se o pedido falha, a chave não fica presa e dá para tentar de novo", async () => {
    const { user, accountId, cat } = await setup();
    const key = "tenta-de-novo-01";
    const wrong = await user
      .post("/v1/entries")
      .set("Idempotency-Key", key)
      .send({
        kind: "expense",
        amount: 100,
        date: "2026-12-04",
        accountId,
        categoryId: cat("salary").id,
      });
    expect(wrong.body.code).toBe("category_kind_mismatch");
    expect(await t.prisma.idempotencyKey.count({ where: { userId: user.id } })).toBe(0);
    const ok = await user
      .post("/v1/entries")
      .set("Idempotency-Key", key)
      .send({
        kind: "expense",
        amount: 100,
        date: "2026-12-04",
        accountId,
        categoryId: cat("food").id,
      });
    expect(ok.status).toBe(201);
  });
});

describe("lista paginada (RNF-API-08)", () => {
  it("vem do mais novo para o mais antigo, em páginas, com filtro de período e de conta", async () => {
    const { user, accountId } = await setup();
    const other = await user
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Carteira", openingBalance: 0 });
    const days = ["2026-12-01", "2026-12-03", "2026-12-03", "2026-12-07", "2026-12-09"];
    for (const date of days) await create(user, { kind: "expense", amount: 100, date, accountId });
    await create(user, {
      kind: "income",
      amount: 100,
      date: "2026-12-05",
      accountId: other.body.id,
    });

    const seen: Entry[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: string = `/v1/entries?limit=2&from=2026-12-01${cursor ? `&cursor=${cursor}` : ""}`;
      const page = await user.get(query);
      expect(page.status).toBe(200);
      seen.push(...page.body.items);
      cursor = page.body.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen.map((e) => e.date)).toEqual([
      "2026-12-09",
      "2026-12-07",
      "2026-12-05",
      "2026-12-03",
      "2026-12-03",
      "2026-12-01",
    ]);
    expect(new Set(seen.map((e) => e.id)).size).toBe(6);

    const window = await user.get("/v1/entries?from=2026-12-03&to=2026-12-07");
    expect(window.body.items).toHaveLength(4);
    const byAccount = await user.get(`/v1/entries?accountId=${other.body.id}`);
    expect(byAccount.body.items.map((e: Entry) => e.kind)).toEqual(["income"]);

    const bad = await user.get("/v1/entries?cursor=lixo");
    expect(bad.body.code).toBe("invalid_cursor");
  });
});

describe("busca por texto ou valor (RF-BUS-01)", () => {
  it("acha pela descrição ou pela categoria, sem diferença de maiúscula, e junta com os outros filtros", async () => {
    const { user, accountId, cat } = await setup();
    const market = await create(user, {
      kind: "expense",
      amount: 18_240,
      date: "2026-12-02",
      accountId,
      categoryId: cat("groceries").id,
      description: "Feira do Mercado Central",
    });
    const pharmacy = await create(user, {
      kind: "expense",
      amount: 4_590,
      date: "2026-11-20",
      accountId,
      description: "Farmácia",
    });
    const salary = await create(user, {
      kind: "income",
      amount: 320_000,
      date: "2026-12-05",
      accountId,
      description: "Salário 50% adiantado",
    });

    const ids = async (query: string) => {
      const res = await user.get(`/v1/entries?${query}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return (res.body.items as Entry[]).map((e) => e.id);
    };

    expect(await ids("q=mercado")).toEqual([market.id]);
    expect(await ids("q=FARMÁ")).toEqual([pharmacy.id]);
    // A categoria do lançamento e a categoria mãe também contam.
    const groceries = cat("groceries");
    const parent = (await user.get("/v1/categories")).body.items.find((c: Category) =>
      c.children.some((child) => child.id === groceries.id),
    ) as Category & { name: string };
    expect(await ids(`q=${encodeURIComponent(parent.name)}`)).toEqual([market.id]);
    // `%` e `_` são texto, não curinga.
    expect(await ids("q=50%25")).toEqual([salary.id]);
    expect(await ids("q=%25")).toEqual([salary.id]);
    expect(await ids("q=_")).toEqual([]);
    // Soma com o período.
    expect(await ids("q=a&from=2026-12-01")).toEqual([salary.id, market.id]);
    expect(await ids("q=nada-parecido")).toEqual([]);
  });

  it("acha pelo valor exato ou numa faixa, em gasto, entrada e transferência", async () => {
    const { user, accountId } = await setup();
    const other = await user
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Carteira", openingBalance: 0 });
    const lunch = await create(user, {
      kind: "expense",
      amount: 4_590,
      date: "2026-12-02",
      accountId,
    });
    const refund = await create(user, {
      kind: "income",
      amount: 4_550,
      date: "2026-12-03",
      accountId,
    });
    await create(user, { kind: "expense", amount: 4_600, date: "2026-12-04", accountId });
    const transfer = await user.post("/v1/transfers").send({
      fromAccountId: accountId,
      toAccountId: other.body.id,
      amount: 4_500,
      date: "2026-12-05",
    });
    expect(transfer.status).toBe(201);

    const ids = async (query: string) =>
      ((await user.get(`/v1/entries?${query}`)).body.items as Entry[]).map((e) => e.id);

    expect(await ids("amountMin=4590&amountMax=4590")).toEqual([lunch.id]);
    expect(await ids("amountMin=4500&amountMax=4599")).toEqual([
      transfer.body.id,
      refund.id,
      lunch.id,
    ]);
    // Com o filtro de conta (que também olha os movimentos), a transferência só aparece na conta dela.
    expect(await ids(`amountMin=4500&amountMax=4500&accountId=${other.body.id}`)).toEqual([
      transfer.body.id,
    ]);
    // Só o mínimo também vale; o saldo inicial (R$ 1.000,00) entra na faixa.
    expect(await ids("amountMin=100000")).toHaveLength(1);

    const inverted = await user.get("/v1/entries?amountMin=200&amountMax=100");
    expect(inverted.status).toBe(400);
    const empty = await user.get("/v1/entries?q=%20%20");
    expect(empty.status).toBe(400);
    const zero = await user.get("/v1/entries?amountMin=0");
    expect(zero.status).toBe(400);
  });
});

describe("evento de uso (seção 8: tempo até o 1º lançamento)", () => {
  it("o primeiro lançamento marca isFirst e os dias desde o cadastro; repetição pela chave não conta", async () => {
    const { user, accountId } = await setup();
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    const body = { kind: "expense", amount: 700, date: "2026-12-04", accountId };
    await user.post("/v1/entries").set("Idempotency-Key", "evento-000001").send(body);
    await user.post("/v1/entries").set("Idempotency-Key", "evento-000001").send(body);
    await create(user, { ...body, kind: "income", paid: false });
    const events = track.mock.calls.filter(([name]) => name === "entry_created");
    track.mockRestore();
    expect(events.map(([, properties]) => properties)).toEqual([
      {
        kind: "expense",
        paid: true,
        hasCategory: false,
        source: "manual",
        isFirst: true,
        daysSinceSignup: 0,
      },
      {
        kind: "income",
        paid: false,
        hasCategory: false,
        source: "manual",
        isFirst: false,
        daysSinceSignup: null,
      },
    ]);
  });
});
