import "reflect-metadata";

import { Body, Controller, Get, type INestApplication, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Throttle } from "@nestjs/throttler";
import { createZodDto } from "nestjs-zod";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { AppModule } from "../src/app.module";
import { CAMPOS_PROIBIDOS } from "../src/comum/logs";
import { lerAmbiente } from "../src/config/ambiente";
import { configurarApp } from "../src/configurar-app";

// Controller só de teste, para exercitar validação e limite sem criar rota de verdade.
class ExemploDto extends createZodDto(
  z.strictObject({ nome: z.string().min(2), valorEmCentavos: z.number().int() }),
) {}

@Controller("teste")
class ControllerDeTeste {
  @Post("validacao")
  validar(@Body() corpo: ExemploDto): ExemploDto {
    return corpo;
  }

  @Throttle({ geral: { limit: 2, ttl: 60_000 } })
  @Get("limite")
  limite(): { ok: true } {
    return { ok: true };
  }

  @Get("quebra")
  quebra(): never {
    throw new Error("segredo interno que não pode aparecer");
  }
}

let app: INestApplication;

beforeAll(async () => {
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ControllerDeTeste],
  }).compile();
  app = modulo.createNestApplication({ logger: false });
  configurarApp(app, lerAmbiente());
  await app.init();
});

afterAll(async () => {
  await app.close();
});

describe("API básica (M0-04)", () => {
  it("GET /health responde ok, fora do /v1", async () => {
    const r = await request(app.getHttpServer()).get("/health");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: "ok" });
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });

  it("rota que não existe responde no formato único de erro", async () => {
    const r = await request(app.getHttpServer()).get("/v1/nao-existe");
    expect(r.status).toBe(404);
    expect(r.body).toEqual({
      codigo: "nao_encontrado",
      mensagem: "Não encontramos o que você procurou.",
    });
  });

  it("rotas de verdade ficam sob /v1", async () => {
    const r = await request(app.getHttpServer()).post("/teste/validacao").send({});
    expect(r.status).toBe(404);
  });

  it("validação devolve os campos com problema", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/teste/validacao")
      .send({ nome: "a", valorEmCentavos: 10.5 });
    expect(r.status).toBe(400);
    expect(r.body.codigo).toBe("dados_invalidos");
    expect(r.body.campos.map((c: { campo: string }) => c.campo).sort()).toEqual([
      "nome",
      "valorEmCentavos",
    ]);
  });

  it("campo que não está no schema é recusado", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/teste/validacao")
      .send({ nome: "Ana", valorEmCentavos: 100, donoId: "outra-pessoa" });
    expect(r.status).toBe(400);
  });

  it("dados certos passam", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/teste/validacao")
      .send({ nome: "Ana", valorEmCentavos: 100 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ nome: "Ana", valorEmCentavos: 100 });
  });

  it("erro interno não vaza detalhes", async () => {
    const r = await request(app.getHttpServer()).get("/v1/teste/quebra");
    expect(r.status).toBe(500);
    expect(r.body.codigo).toBe("erro_interno");
    expect(JSON.stringify(r.body)).not.toContain("segredo");
  });

  it("limite de requisições responde 429 com Retry-After", async () => {
    const servidor = app.getHttpServer();
    await request(servidor).get("/v1/teste/limite").expect(200);
    await request(servidor).get("/v1/teste/limite").expect(200);
    const r = await request(servidor).get("/v1/teste/limite");
    expect(r.status).toBe(429);
    expect(r.headers["retry-after"]).toBeDefined();
    expect(r.body.codigo).toBe("muitas_requisicoes");
  });

  it("Swagger em /docs com o documento OpenAPI", async () => {
    const r = await request(app.getHttpServer()).get("/docs-json");
    expect(r.status).toBe(200);
    expect(r.body.openapi).toMatch(/^3\./);
    expect(Object.keys(r.body.paths)).toContain("/health");
  });
});

describe("logs sem dados pessoais", () => {
  it("remove e-mail, token, cookie e corpo", () => {
    const linhas: string[] = [];
    const log = pino(
      { redact: { paths: CAMPOS_PROIBIDOS, censor: "[removido]" } },
      { write: (l: string) => linhas.push(l) },
    );
    log.info({
      req: { headers: { authorization: "Bearer abc", cookie: "sessao=xyz" }, body: { valor: 1 } },
      usuario: { email: "ana@exemplo.com", token: "t0k3n" },
    });
    const saida = linhas.join("");
    for (const proibido of ["Bearer abc", "sessao=xyz", "ana@exemplo.com", "t0k3n", '"valor"']) {
      expect(saida).not.toContain(proibido);
    }
  });
});

describe("configuração", () => {
  it("recusa configuração inválida na subida", () => {
    expect(() => lerAmbiente({ PORTA: "abc" })).toThrow(/PORTA/);
  });
});
