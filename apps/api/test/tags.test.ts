import { TagList } from "@rumo/tipos";
import type { TagView } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MAX_TAGS_PER_SPACE } from "../src/tags/tags.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Tags livres no lançamento (M3-19, RF-LAN-09). "Outro usuário não acessa" fica no ownership.test.ts.

interface Entry {
  id: string;
  tagIds: string[];
  version: number;
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function setup() {
  const user = await t.signIn("ana");
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Banco", openingBalance: 100_000, openingDate: "2026-11-01" });
  expect(account.status).toBe(201);
  return { user, accountId: account.body.id as string };
}

const newTag = async (user: TestUser, name: string) => {
  const res = await user.post("/v1/tags").send({ name });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as TagView;
};

const newEntry = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/entries").send({ kind: "expense", date: "2026-12-05", ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Entry;
};

const tags = async (user: TestUser) => (await user.get("/v1/tags")).body.items as TagView[];

/** Ids que não existem no banco, no formato certo. */
const fakeId = (i: number) => `0197f0a0-0000-7000-8000-${String(i).padStart(12, "0")}`;

describe("tags (RF-LAN-09)", () => {
  it("cria, lista em ordem alfabética e limpa os espaços do nome", async () => {
    const { user } = await setup();
    expect(await tags(user)).toEqual([]);
    const travel = await newTag(user, "  Viagem   praia ");
    await newTag(user, "Reforma");
    expect(travel).toMatchObject({ name: "Viagem praia", entryCount: 0, version: 1 });
    expect((await tags(user)).map((x) => x.name)).toEqual(["Reforma", "Viagem praia"]);
    // A resposta tem os campos do contrato, nem mais nem menos (RNF-API-07).
    const { body } = await user.get("/v1/tags");
    expect(TagList.parse(body)).toEqual(body);
  });

  it("não deixa duas tags com o mesmo nome, nem trocando maiúsculas", async () => {
    const { user } = await setup();
    await newTag(user, "Reforma");
    const again = await user.post("/v1/tags").send({ name: " REFORMA " });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("name_taken");
  });

  it("recusa nome vazio ou comprido demais", async () => {
    const { user } = await setup();
    expect((await user.post("/v1/tags").send({ name: "   " })).status).toBe(400);
    expect((await user.post("/v1/tags").send({ name: "x".repeat(41) })).status).toBe(400);
  });

  it("renomeia com a versão certa e recusa a versão velha", async () => {
    const { user } = await setup();
    const tag = await newTag(user, "Viagem");
    const renamed = await user
      .patch(`/v1/tags/${tag.id}`)
      .send({ version: tag.version, name: "Viagem praia" });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: "Viagem praia", version: 2 });
    const stale = await user.patch(`/v1/tags/${tag.id}`).send({ version: 1, name: "Outra" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
  });

  it("renomear para o nome de outra tag dá conflito", async () => {
    const { user } = await setup();
    await newTag(user, "Reforma");
    const tag = await newTag(user, "Viagem");
    const clash = await user.patch(`/v1/tags/${tag.id}`).send({ version: 1, name: "reforma" });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("name_taken");
  });

  it("para de criar no limite por espaço", async () => {
    const { user } = await setup();
    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
    await t.prisma.tag.createMany({
      data: Array.from({ length: MAX_TAGS_PER_SPACE }, (_, i) => ({
        spaceId: member.spaceId,
        name: `Tag ${i}`,
        nameKey: `tag ${i}`,
      })),
    });
    const over = await user.post("/v1/tags").send({ name: "Mais uma" });
    expect(over.status).toBe(422);
    expect(over.body.code).toBe("too_many_tags");
  });
});

describe("tags no lançamento", () => {
  it("marca ao criar, conta na lista de tags e filtra a lista de lançamentos", async () => {
    const { user, accountId } = await setup();
    const travel = await newTag(user, "Viagem");
    const home = await newTag(user, "Reforma");
    const both = await newEntry(user, { amount: 1_000, accountId, tagIds: [travel.id, home.id] });
    const plain = await newEntry(user, { amount: 2_000, accountId });
    expect([...both.tagIds].sort()).toEqual([travel.id, home.id].sort());
    expect(plain.tagIds).toEqual([]);

    const list = await user.get(`/v1/entries?tagId=${travel.id}`);
    expect(list.status).toBe(200);
    expect(list.body.items.map((e: Entry) => e.id)).toEqual([both.id]);
    expect((await tags(user)).find((x) => x.id === travel.id)?.entryCount).toBe(1);

    // Na lixeira, o lançamento sai da contagem.
    expect((await user.del(`/v1/entries/${both.id}`)).status).toBe(204);
    expect((await tags(user)).find((x) => x.id === travel.id)?.entryCount).toBe(0);
  });

  it("editar troca todas as tags, `[]` tira todas e o histórico guarda antes e depois", async () => {
    const { user, accountId } = await setup();
    const travel = await newTag(user, "Viagem");
    const home = await newTag(user, "Reforma");
    const entry = await newEntry(user, { amount: 1_000, accountId, tagIds: [travel.id] });

    const swapped = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: entry.version, tagIds: [home.id] });
    expect(swapped.status).toBe(200);
    expect(swapped.body.tagIds).toEqual([home.id]);

    // Sem `tagIds`, as tags ficam como estão.
    const other = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: swapped.body.version, description: "Tinta" });
    expect(other.body.tagIds).toEqual([home.id]);

    const cleared = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: other.body.version, tagIds: [] });
    expect(cleared.body.tagIds).toEqual([]);

    const logs = await t.prisma.auditLog.findMany({
      where: { entityType: "entry", entityId: entry.id },
      orderBy: { createdAt: "asc" },
      select: { changes: true },
    });
    expect(logs.map((l) => (l.changes as Record<string, unknown>).tagIds)).toEqual([
      [null, [travel.id]],
      [[travel.id], [home.id]],
      undefined,
      [[home.id], []],
    ]);
  });

  it("apagar a tag tira ela dos lançamentos, que continuam", async () => {
    const { user, accountId } = await setup();
    const travel = await newTag(user, "Viagem");
    const entry = await newEntry(user, { amount: 1_000, accountId, tagIds: [travel.id] });
    expect((await user.del(`/v1/tags/${travel.id}`)).status).toBe(204);
    const after = await user.get(`/v1/entries/${entry.id}`);
    expect(after.status).toBe(200);
    expect(after.body.tagIds).toEqual([]);
    expect((await user.del(`/v1/tags/${travel.id}`)).status).toBe(404);
  });

  it("recusa tag que não existe, repetida ou mais de 10", async () => {
    const { user, accountId } = await setup();
    const travel = await newTag(user, "Viagem");
    const base = { kind: "expense", amount: 1, date: "2026-12-01", accountId };

    const missing = await user.post("/v1/entries").send({ ...base, tagIds: [fakeId(1)] });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe("tag_not_found");

    const repeated = await user
      .post("/v1/entries")
      .send({ ...base, tagIds: [travel.id, travel.id] });
    expect(repeated.status).toBe(400);

    const many = Array.from({ length: 11 }, (_, i) => fakeId(i));
    expect((await user.post("/v1/entries").send({ ...base, tagIds: many })).status).toBe(400);
  });
});
