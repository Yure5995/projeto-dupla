import { maskCpf } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Perfil: nome e cidade (M2-20, RF-CON-09). "Outro usuário não acessa" fica no ownership.test.ts.

const URL = "/v1/me/profile";
let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe("perfil", () => {
  it("sem login, ver e editar dão 401", async () => {
    const read = await t.http().get(URL);
    expect(read.status).toBe(401);
    expect(read.body.code).toBe("unauthenticated");
    const write = await t
      .http()
      .patch(URL)
      .set("X-Requested-With", "rumo")
      .send({ version: 1, name: "Ana" });
    expect(write.status).toBe(401);
  });

  it("conta sem perfil devolve os campos vazios", async () => {
    const ana = await t.signIn("ana");
    const response = await ana.get(URL);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      name: null,
      city: null,
      maskedCpf: maskCpf(ana.cpf),
      version: 1,
    });
  });

  it("mostra o CPF só mascarado e não deixa mudar (M2-24)", async () => {
    const ana = await t.signIn("ana");
    const response = await ana.get(URL);
    expect(response.body.maskedCpf).toMatch(/^\*{3}\.\d{3}\.\d{3}-\*{2}$/);
    expect(response.text).not.toContain(ana.cpf);
    expect((await ana.patch(URL).send({ version: 1, cpf: "529.982.247-25" })).status).toBe(400);
  });

  it("conta criada antes do CPF devolve null", async () => {
    const ana = await t.signIn("ana");
    await t.prisma.user.update({
      where: { id: ana.id },
      data: { cpfCiphertext: null, cpfHash: null },
    });
    expect((await ana.get(URL)).body.maskedCpf).toBeNull();
  });

  it("salva arrumando os espaços, e muda só o campo enviado", async () => {
    const ana = await t.signIn("ana");
    const saved = await ana
      .patch(URL)
      .send({ version: 1, name: "  Ana   Maria ", city: "São Paulo" });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ name: "Ana Maria", city: "São Paulo", version: 2 });

    const moved = await ana.patch(URL).send({ version: 2, city: "Recife" });
    expect(moved.body).toMatchObject({ name: "Ana Maria", city: "Recife", version: 3 });
    expect((await ana.get(URL)).body).toEqual(moved.body);
  });

  it("vazio ou null apaga o campo", async () => {
    const ana = await t.signIn("ana");
    await ana.patch(URL).send({ version: 1, name: "Ana", city: "Recife" });
    const cleared = await ana.patch(URL).send({ version: 2, name: "   ", city: null });
    expect(cleared.body).toMatchObject({ name: null, city: null, version: 3 });
  });

  it("versão antiga dá 409 e não muda nada", async () => {
    const ana = await t.signIn("ana");
    await ana.patch(URL).send({ version: 1, name: "Ana" });
    const stale = await ana.patch(URL).send({ version: 1, name: "Outra" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    expect((await ana.get(URL)).body.name).toBe("Ana");
  });

  it("recusa texto longo, campo desconhecido e pedido sem mudança", async () => {
    const ana = await t.signIn("ana");
    expect((await ana.patch(URL).send({ version: 1, name: "a".repeat(80) })).status).toBe(200);
    const bodies = [
      { version: 2, name: "a".repeat(81) },
      { version: 2, city: "a".repeat(81) },
      { version: 2, name: "Ana", email: "outro@exemplo.com" },
      { version: 2 },
      { name: "Ana" },
    ];
    for (const body of bodies) {
      const response = await ana.patch(URL).send(body);
      expect(response.status).toBe(400);
      expect(response.body.code).toBe("validation_failed");
    }
  });
});
