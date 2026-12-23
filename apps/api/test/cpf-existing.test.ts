import { maskCpf } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CPF_CONTEXT } from "../src/auth/auth.constants";
import type { ApiError } from "../src/common/api-error";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { ProfileService } from "../src/profile/profile.service";
import { freshCpf } from "./support/cpf";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// CPF de quem já tinha conta (M2-24). "Outro usuário não acessa" fica no ownership.test.ts.

const URL = "/v1/me/profile/cpf";
let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Conta como as criadas antes do CPF no cadastro. */
async function oldAccount(label: string): Promise<TestUser> {
  const user = await t.signIn(label);
  await t.prisma.user.update({
    where: { id: user.id },
    data: { cpfCiphertext: null, cpfHash: null },
  });
  return user;
}

const refusalsOf = (userId: string) =>
  t.prisma.securityEvent.findMany({ where: { userId, kind: "login_failed" } });

describe("informar o CPF numa conta antiga", () => {
  it("sem login dá 401", async () => {
    const r = await t.http().post(URL).set("X-Requested-With", "rumo").send({ cpf: freshCpf() });
    expect(r.status).toBe(401);
  });

  it("guarda cifrado, mostra mascarado e não muda a versão do perfil", async () => {
    const ana = await oldAccount("antiga");
    const cpf = freshCpf();
    const typed = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    const r = await ana.post(URL).send({ cpf: typed });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ name: null, city: null, maskedCpf: maskCpf(cpf), version: 1 });

    const cipher = FieldCipher.fromEnv(readEnv());
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: ana.id } });
    expect(cipher.decrypt(row.cpfCiphertext!, CPF_CONTEXT)).toBe(cpf);
    expect(Buffer.from(row.cpfHash!)).toEqual(Buffer.from(cipher.blindIndex(cpf, CPF_CONTEXT)));
  });

  it("número errado é recusado sem repetir o número e sem gastar tentativa", async () => {
    const ana = await oldAccount("errada");
    const r = await ana.post(URL).send({ cpf: "529.982.247-24" });
    expect(r.status).toBe(400);
    expect(r.body.fields).toEqual([{ field: "cpf", message: "Confira os números do CPF" }]);
    expect(r.text).not.toContain("529");
    expect(await refusalsOf(ana.id)).toHaveLength(0);
  });

  it("quem já informou não troca", async () => {
    const ana = await t.signIn("nova");
    const r = await ana.post(URL).send({ cpf: freshCpf() });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("cpf_already_set");
    expect((await ana.get("/v1/me/profile")).body.maskedCpf).toBe(maskCpf(ana.cpf));
  });

  it("uma conta por CPF: recusa sem dizer o motivo, e dá para corrigir", async () => {
    const owner = await t.signIn("dona");
    const ana = await oldAccount("repetida");
    const refused = await ana.post(URL).send({ cpf: owner.cpf });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("cpf_refused");
    expect(refused.body.message).not.toMatch(/já|existe|cadastrad|outra conta/i);
    const [event] = await refusalsOf(ana.id);
    expect(event!.details).toEqual({ reason: "cpf_refused" });
    expect((await ana.post(URL).send({ cpf: freshCpf() })).status).toBe(200);
  });

  it("depois de 5 recusas espera 24 h", async () => {
    const owner = await t.signIn("dona");
    const ana = await oldAccount("testa");
    const codes: string[] = [];
    for (let i = 0; i < 6; i++) {
      codes.push((await ana.post(URL).send({ cpf: owner.cpf })).body.code as string);
    }
    expect(codes).toEqual([...Array<string>(5).fill("cpf_refused"), "too_many_requests"]);

    const blocked = await ana.post(URL).send({ cpf: freshCpf() });
    expect(blocked.status).toBe(429);
    const wait = Number(blocked.headers["retry-after"]);
    expect(wait).toBeGreaterThan(86_000);
    expect(wait).toBeLessThanOrEqual(86_400);
    // O limite é de cada pessoa.
    const bia = await oldAccount("outra");
    expect((await bia.post(URL).send({ cpf: freshCpf() })).status).toBe(200);
  });

  // Direto no serviço: o banco de teste (PGlite) tem uma sessão só e embaralha pedidos HTTP juntos.
  it("pedidos juntos não passam do limite nem deixam um CPF em duas contas", async () => {
    const profile = t.app.get(ProfileService, { strict: false });
    const codeOf = (userId: string, cpf: string) =>
      profile.setCpf(userId, cpf).then(
        () => "ok",
        (error: unknown) => (error as ApiError).code,
      );
    const owner = await t.signIn("dona");
    const ana = await oldAccount("junto");
    const many = await Promise.all(Array.from({ length: 7 }, () => codeOf(ana.id, owner.cpf)));
    expect(many.filter((code) => code === "cpf_refused")).toHaveLength(5);
    expect(many.filter((code) => code === "too_many_requests")).toHaveLength(2);

    const [bia, caio] = [await oldAccount("junto"), await oldAccount("junto")];
    const cpf = freshCpf();
    const pair = await Promise.all([codeOf(bia.id, cpf), codeOf(caio.id, cpf)]);
    expect(pair.sort()).toEqual(["cpf_refused", "ok"]);
  });
});

describe("sem informar o CPF, a pessoa continua no controle da conta", () => {
  async function code(user: TestUser, purpose: "data_export" | "account_deletion") {
    expect((await user.post("/v1/me/identity-code").send({ purpose })).status).toBe(202);
    return t.mailer.lastIdentityCodeFor(user.email, purpose)!;
  }

  it("exporta os dados", async () => {
    const ana = await oldAccount("exporta");
    const file = await ana.post("/v1/me/export").send({ code: await code(ana, "data_export") });
    expect(file.status).toBe(200);
  });

  it("marca e cancela a exclusão da conta", async () => {
    const ana = await oldAccount("apaga");
    const right = await code(ana, "account_deletion");
    expect((await ana.post("/v1/me/deletion").send({ code: right })).status).toBe(200);
    expect((await ana.get("/v1/me/deletion")).body.status).toBe("scheduled");
    expect((await ana.del("/v1/me/deletion")).status).toBe(204);
  });

  it("sai da conta, inclusive depois de gastar as tentativas do CPF", async () => {
    const owner = await t.signIn("dona");
    const ana = await oldAccount("sai");
    for (let i = 0; i < 6; i++) await ana.post(URL).send({ cpf: owner.cpf });
    expect((await ana.post("/v1/auth/logout")).status).toBe(204);
    expect((await ana.get("/v1/me")).status).toBe(401);
  });
});
