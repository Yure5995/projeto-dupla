import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DEFAULT_CATEGORIES } from "../src/categories/default-categories";
import { SpacesService } from "../src/spaces/spaces.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Categorias (M2-02, RF-CAT-01..03). "Outro usuário não acessa" fica no ownership.test.ts.

interface Item {
  id: string;
  parentId: string | null;
  kind: "expense" | "income";
  name: string;
  systemKey: string | null;
  icon: string | null;
  color: string | null;
  hidden: boolean;
  version: number;
  children: Item[];
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const tree = async (user: TestUser) => {
  const res = await user.get("/v1/categories");
  expect(res.status).toBe(200);
  return res.body.items as Item[];
};
const byKey = (items: Item[], key: string) => items.find((c) => c.systemKey === key)!;

describe("categorias padrão (RF-CAT-01, RF-CAT-03)", () => {
  it("a pessoa já começa com as de gasto, com subcategorias, e as de entrada separadas", async () => {
    const ana = await t.signIn("ana");
    const items = await tree(ana);

    const expense = items.filter((c) => c.kind === "expense").map((c) => c.name);
    expect(expense).toEqual([
      "Moradia",
      "Alimentação",
      "Transporte",
      "Saúde",
      "Educação",
      "Lazer",
      "Compras",
      "Contas",
      "Outros",
    ]);
    const income = items.filter((c) => c.kind === "income").map((c) => c.name);
    expect(income).toEqual(["Salário", "Extra", "Reembolso", "Rendimento", "Outros"]);

    const food = byKey(items, "food");
    expect(food.children.map((c) => c.name)).toEqual(["Mercado", "Restaurantes", "Delivery"]);
    expect(food.children.every((c) => c.kind === "expense" && c.parentId === food.id)).toBe(true);
    expect(byKey(items, "salary").children).toEqual([]);
  });

  it("abrir de novo, ou duas vezes ao mesmo tempo, não duplica nada", async () => {
    const ana = await t.signIn("ana");
    const spaces = t.app.get(SpacesService);
    const [a, b] = await Promise.all([
      spaces.personalSpaceId(ana.id),
      spaces.personalSpaceId(ana.id),
    ]);
    expect(a).toBe(b);
    await tree(ana);
    await tree(ana);

    const total = DEFAULT_CATEGORIES.reduce((sum, c) => sum + 1 + c.children.length, 0);
    expect(await t.prisma.category.count({ where: { spaceId: a } })).toBe(total);
    expect(await t.prisma.spaceMember.count({ where: { userId: ana.id } })).toBe(1);
  });
});

describe("criar, renomear e ocultar (RF-CAT-02)", () => {
  it("cria categoria principal e subcategoria; a sub herda o tipo da principal", async () => {
    const ana = await t.signIn("ana");
    const pets = await ana
      .post("/v1/categories")
      .send({ name: "  Pets  ", kind: "expense", icon: "paw-print", color: "#AA5500" });
    expect(pets.status).toBe(201);
    expect(pets.body).toMatchObject({
      name: "Pets",
      kind: "expense",
      parentId: null,
      systemKey: null,
      icon: "paw-print",
      color: "#AA5500",
      hidden: false,
      version: 1,
    });

    const vet = await ana
      .post("/v1/categories")
      .send({ name: "Veterinário", parentId: pets.body.id });
    expect(vet.status).toBe(201);
    expect(vet.body).toMatchObject({ kind: "expense", parentId: pets.body.id });

    const items = await tree(ana);
    expect(items.filter((c) => c.kind === "expense").at(-1)).toMatchObject({
      name: "Pets",
      children: [expect.objectContaining({ name: "Veterinário" })],
    });
  });

  it("recusa sub de sub, tipo diferente da principal, nome repetido entre irmãs e falta de tipo", async () => {
    const ana = await t.signIn("ana");
    const items = await tree(ana);
    const food = byKey(items, "food");
    const groceries = food.children[0]!;

    const deep = await ana.post("/v1/categories").send({ name: "Feira", parentId: groceries.id });
    expect(deep.status).toBe(400);
    expect(deep.body.code).toBe("invalid_parent");

    const mixed = await ana
      .post("/v1/categories")
      .send({ name: "Vale", kind: "income", parentId: food.id });
    expect(mixed.body.code).toBe("invalid_parent");

    // Maiúsculas e minúsculas contam igual.
    const repeated = await ana.post("/v1/categories").send({ name: "mercado", parentId: food.id });
    expect(repeated.status).toBe(409);
    expect(repeated.body.code).toBe("name_taken");

    // Mesmo nome em outro tipo pode ("Outros" existe em gasto e em entrada).
    const otherKind = await ana.post("/v1/categories").send({ name: "Mercado", kind: "income" });
    expect(otherKind.status).toBe(201);

    const noKind = await ana.post("/v1/categories").send({ name: "Sem tipo" });
    expect(noKind.status).toBe(400);
    expect(noKind.body.code).toBe("validation_failed");
  });

  it("renomeia e troca a cor de uma padrão; a chave dela continua a mesma", async () => {
    const ana = await t.signIn("ana");
    const housing = byKey(await tree(ana), "housing");
    const res = await ana
      .patch(`/v1/categories/${housing.id}`)
      .send({ version: housing.version, name: "Casa", color: "#112233" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: "Casa",
      systemKey: "housing",
      color: "#112233",
      version: 2,
    });

    const taken = await ana
      .patch(`/v1/categories/${housing.id}`)
      .send({ version: 2, name: "transporte" });
    expect(taken.body.code).toBe("name_taken");
  });

  it("oculta e mostra de novo, sem apagar", async () => {
    const ana = await t.signIn("ana");
    const leisure = byKey(await tree(ana), "leisure");
    const hidden = await ana
      .patch(`/v1/categories/${leisure.id}`)
      .send({ version: leisure.version, hidden: true });
    expect(hidden.body).toMatchObject({ hidden: true, version: 2 });
    expect(byKey(await tree(ana), "leisure").hidden).toBe(true);

    const shown = await ana
      .patch(`/v1/categories/${leisure.id}`)
      .send({ version: 2, hidden: false });
    expect(shown.body).toMatchObject({ hidden: false, version: 3 });
  });

  it("versão antiga (outro aparelho salvou antes) recebe 409 e não sobrescreve (RNF-DAD-09)", async () => {
    const ana = await t.signIn("ana");
    const health = byKey(await tree(ana), "health");
    const first = await ana
      .patch(`/v1/categories/${health.id}`)
      .send({ version: health.version, name: "Saúde e bem-estar" });
    expect(first.status).toBe(200);

    const stale = await ana
      .patch(`/v1/categories/${health.id}`)
      .send({ version: health.version, name: "Médico" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    expect(byKey(await tree(ana), "health").name).toBe("Saúde e bem-estar");
  });

  it("id que não existe dá 404", async () => {
    const ana = await t.signIn("ana");
    const res = await ana
      .patch("/v1/categories/0190f0f0-0000-7000-8000-000000000000")
      .send({ version: 1, name: "X" });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("not_found");
  });
});
