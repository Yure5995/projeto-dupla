import { CategoryRuleList, normalizeDescription } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MAX_RULES } from "../src/category-rules/category-rules.service";
import { SpacesService } from "../src/spaces/spaces.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Regras de categoria (M3-17, RF-LAN-11). A sugestão na importação é testada em `imports.test.ts`.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function category(user: TestUser, name: string) {
  const res = await user.post("/v1/categories").send({ name, kind: "expense" });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

describe("normalizeDescription", () => {
  it("tira acento, caixa e símbolos, e junta os espaços", () => {
    expect(normalizeDescription("  PAG*iFood  São Paulo ")).toBe("pag ifood sao paulo");
    expect(normalizeDescription("Pão de Açúcar - 123")).toBe("pao de acucar 123");
    expect(normalizeDescription("***")).toBe("");
  });
});

describe("regras de categoria", () => {
  it("cria, lista, muda e apaga, com o texto normalizado", async () => {
    const user = await t.signIn("regras");
    const food = await category(user, "Delivery");
    const other = await category(user, "Lanche");

    const created = await user
      .post("/v1/category-rules")
      .send({ pattern: "  iFóod ", categoryId: food });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ pattern: "ifood", categoryId: food, version: 1 });
    const id = created.body.id as string;

    const repeated = await user
      .post("/v1/category-rules")
      .send({ pattern: "IFOOD", categoryId: other });
    expect(repeated.status).toBe(409);
    expect(repeated.body.code).toBe("rule_exists");

    const list = (await user.get("/v1/category-rules")).body;
    expect(list.items).toEqual([created.body]);
    // A resposta tem os campos do contrato, nem mais nem menos (RNF-API-07).
    expect(CategoryRuleList.parse(list)).toEqual(list);

    const changed = await user
      .patch(`/v1/category-rules/${id}`)
      .send({ version: 1, categoryId: other, pattern: "ifood sp" });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ pattern: "ifood sp", categoryId: other, version: 2 });

    const stale = await user.patch(`/v1/category-rules/${id}`).send({ version: 1, pattern: "x y" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");

    expect((await user.del(`/v1/category-rules/${id}`)).status).toBe(204);
    expect((await user.del(`/v1/category-rules/${id}`)).status).toBe(404);
    expect((await user.get("/v1/category-rules")).body.items).toEqual([]);
  });

  it("recusa texto curto, categoria oculta, de outra pessoa e regra demais", async () => {
    const user = await t.signIn("recusa");
    const other = await t.signIn("outra");
    const food = await category(user, "Feira");

    const short = await user
      .post("/v1/category-rules")
      .send({ pattern: " ! a ", categoryId: food });
    expect(short.status).toBe(400);

    const foreign = await category(other, "Dela");
    const notMine = await user
      .post("/v1/category-rules")
      .send({ pattern: "feira", categoryId: foreign });
    expect(notMine.status).toBe(404);

    const hidden = await category(user, "Escondida");
    await user.patch(`/v1/categories/${hidden}`).send({ version: 1, hidden: true });
    const onHidden = await user
      .post("/v1/category-rules")
      .send({ pattern: "feira", categoryId: hidden });
    expect(onHidden.status).toBe(400);
    expect(onHidden.body.code).toBe("category_hidden");

    const spaceId = await t.app.get(SpacesService).personalSpaceId(user.id);
    await t.prisma.categoryRule.createMany({
      data: Array.from({ length: MAX_RULES }, (_, i) => ({
        spaceId,
        categoryId: food,
        pattern: `regra ${String(i)}`,
      })),
    });
    const tooMany = await user
      .post("/v1/category-rules")
      .send({ pattern: "mais uma", categoryId: food });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.code).toBe("too_many_rules");
  });
});
