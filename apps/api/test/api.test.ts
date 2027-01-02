import "reflect-metadata";

import { Body, Controller, Get, type INestApplication, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Throttle } from "@nestjs/throttler";
import {
  CategoryRule,
  Comparison,
  ContributionResult,
  CurrentGoal,
  CurrentPlan,
  DiagnosisResult,
  Goal,
  GoalContributionList,
  MonthlyIncome,
  Plan,
  Tag,
} from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { AppModule } from "../src/app.module";
import { REDACTED_PATHS } from "../src/common/logging";
import { Public } from "../src/common/public.decorator";
import { readEnv } from "../src/config/env";
import { setupApp } from "../src/setup-app";

// Controller só de teste, para exercitar validação e limite sem criar rota de verdade.
class ExampleDto extends createZodDto(
  z.strictObject({ name: z.string().min(2), amountCents: z.number().int() }),
) {}

@Public()
@Controller("test")
class TestOnlyController {
  @Post("validation")
  validate(@Body() body: ExampleDto): ExampleDto {
    return body;
  }

  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  @Get("limit")
  limit(): { ok: true } {
    return { ok: true };
  }

  @Get("crash")
  crash(): never {
    throw new Error("segredo interno que não pode aparecer");
  }
}

let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [TestOnlyController],
  }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  setupApp(app, readEnv());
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
    const r = await request(app.getHttpServer()).get("/v1/does-not-exist");
    expect(r.status).toBe(404);
    expect(r.body).toEqual({
      code: "not_found",
      message: "Não encontramos o que você procurou.",
    });
  });

  it("rotas de verdade ficam sob /v1", async () => {
    const r = await request(app.getHttpServer()).post("/test/validation").send({});
    expect(r.status).toBe(404);
  });

  it("validação devolve os campos com problema", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/test/validation")
      .set("X-Requested-With", "rumo")
      .send({ name: "a", amountCents: 10.5 });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe("validation_failed");
    expect(r.body.fields.map((c: { field: string }) => c.field).sort()).toEqual([
      "amountCents",
      "name",
    ]);
  });

  it("campo que não está no schema é recusado", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/test/validation")
      .set("X-Requested-With", "rumo")
      .send({ name: "Ana", amountCents: 100, ownerId: "outra-pessoa" });
    expect(r.status).toBe(400);
  });

  it("dados certos passam", async () => {
    const r = await request(app.getHttpServer())
      .post("/v1/test/validation")
      .set("X-Requested-With", "rumo")
      .send({ name: "Ana", amountCents: 100 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ name: "Ana", amountCents: 100 });
  });

  it("erro interno não vaza detalhes", async () => {
    const r = await request(app.getHttpServer()).get("/v1/test/crash");
    expect(r.status).toBe(500);
    expect(r.body.code).toBe("internal_error");
    expect(JSON.stringify(r.body)).not.toContain("segredo");
  });

  it("limite de requisições responde 429 com Retry-After", async () => {
    const server = app.getHttpServer();
    await request(server).get("/v1/test/limit").expect(200);
    await request(server).get("/v1/test/limit").expect(200);
    const r = await request(server).get("/v1/test/limit");
    expect(r.status).toBe(429);
    expect(r.headers["retry-after"]).toBeDefined();
    expect(r.body.code).toBe("too_many_requests");
  });

  it("Swagger em /docs com o documento OpenAPI", async () => {
    const r = await request(app.getHttpServer()).get("/docs-json");
    expect(r.status).toBe(200);
    expect(r.body.openapi).toMatch(/^3\./);
    expect(Object.keys(r.body.paths)).toContain("/health");
  });

  it("o Swagger descreve o que as rotas de tags e regras devolvem (RNF-API-07)", async () => {
    const { paths, components } = (await request(app.getHttpServer()).get("/docs-json")).body;
    const schemaOf = (path: string, method: string, status: number) => {
      const { $ref } = paths[path][method].responses[status].content["application/json"].schema;
      return components.schemas[$ref.split("/").pop()];
    };
    expect(Object.keys(schemaOf("/v1/tags", "post", 201).properties)).toEqual(
      Object.keys(Tag.shape),
    );
    expect(Object.keys(schemaOf("/v1/category-rules/{id}", "patch", 200).properties)).toEqual(
      Object.keys(CategoryRule.shape),
    );
    for (const path of ["/v1/tags", "/v1/category-rules"]) {
      expect(schemaOf(path, "get", 200).properties.items.type).toBe("array");
    }
  });

  it("o Swagger descreve o que as rotas de meta, plano e diagnóstico devolvem (RNF-API-07)", async () => {
    const { paths, components } = (await request(app.getHttpServer()).get("/docs-json")).body;
    const fields = (path: string, method: string, status: number) => {
      const { $ref } = paths[path][method].responses[status].content["application/json"].schema;
      return Object.keys(components.schemas[$ref.split("/").pop()].properties);
    };
    const routes: [string, string, number, { shape: object }][] = [
      ["/v1/goal", "get", 200, CurrentGoal],
      ["/v1/goal", "post", 201, Goal],
      ["/v1/goal", "patch", 200, Goal],
      ["/v1/goal/contributions", "get", 200, GoalContributionList],
      ["/v1/goal/contributions", "post", 201, ContributionResult],
      ["/v1/plan/compare", "post", 200, Comparison],
      ["/v1/plan", "get", 200, CurrentPlan],
      ["/v1/plan", "post", 201, Plan],
      ["/v1/plan/income", "get", 200, MonthlyIncome],
      ["/v1/diagnosis", "post", 201, DiagnosisResult],
    ];
    for (const [path, method, status, contract] of routes) {
      expect(fields(path, method, status), `${method} ${path}`).toEqual(
        Object.keys(contract.shape),
      );
    }
  });

  it("toda resposta leva os cabeçalhos de segurança (RNF-SEG-22)", async () => {
    const r = await request(app.getHttpServer()).get("/health");
    expect(r.headers["content-security-policy"]).toBe(
      "default-src 'none';base-uri 'none';form-action 'none';frame-ancestors 'none'",
    );
    expect(r.headers["strict-transport-security"]).toBe("max-age=31536000");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["x-frame-options"]).toBe("DENY");
    expect(r.headers["referrer-policy"]).toBe("no-referrer");
    expect(r.headers["cross-origin-resource-policy"]).toBe("same-origin");

    const erro = await request(app.getHttpServer()).get("/v1/does-not-exist");
    expect(erro.headers["content-security-policy"]).toContain("default-src 'none'");
  });

  it("a página do Swagger continua abrindo com o CSP dela", async () => {
    const server = app.getHttpServer();
    const page = await request(server).get("/docs/").redirects(1);
    expect(page.status).toBe(200);
    expect(page.text).toContain("swagger-ui-bundle.js");
    const csp = page.headers["content-security-policy"];
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    // Nada de outro site, nem estilo ou fonte.
    expect(csp).not.toContain("https:");
    expect(csp).toContain("img-src 'self' data:");
    expect(page.headers["x-frame-options"]).toBe("DENY");

    const script = await request(server).get("/docs/swagger-ui-bundle.js");
    expect(script.status).toBe(200);
  });

  it("pedido grande demais responde 413 no formato único de erro, sem mudar o limite", async () => {
    const send = (kilobytes: number) =>
      request(app.getHttpServer())
        .post("/v1/test/validation")
        .set("X-Requested-With", "rumo")
        .send({ name: "a".repeat(kilobytes * 1024), amountCents: 100 });
    expect((await send(99)).status).toBe(201);
    const r = await send(101);
    expect(r.status).toBe(413);
    expect(r.body).toEqual({
      code: "payload_too_large",
      message: "O que você enviou é grande demais.",
    });
  });
});

describe("documentação conforme o ambiente (RNF-API-02)", () => {
  const paths = ["/docs", "/docs/", "/docs/swagger-ui-bundle.js", "/docs-json", "/docs-yaml"];

  async function statusOf(NODE_ENV: "development" | "production"): Promise<number[]> {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const other = moduleRef.createNestApplication({ logger: false });
    setupApp(other, { ...readEnv(), NODE_ENV });
    await other.init();
    try {
      const server = other.getHttpServer();
      await request(server).get("/health").expect(200);
      const statuses: number[] = [];
      for (const path of paths) statuses.push((await request(server).get(path)).status);
      if (NODE_ENV === "production") {
        const page = await request(server).get("/docs");
        expect(page.body.code).toBe("not_found");
        expect(page.headers["content-security-policy"]).toContain("default-src 'none'");
      }
      return statuses;
    } finally {
      await other.close();
    }
  }

  it("em produção nada da documentação abre", async () => {
    expect(await statusOf("production")).toEqual([404, 404, 404, 404, 404]);
  });

  it("em desenvolvimento continua aberta", async () => {
    expect(await statusOf("development")).toEqual([200, 200, 200, 200, 200]);
  });
});

describe("logs sem dados pessoais", () => {
  it("remove e-mail, token, cookie e corpo", () => {
    const lines: string[] = [];
    const log = pino(
      { redact: { paths: REDACTED_PATHS, censor: "[removido]" } },
      { write: (l: string) => lines.push(l) },
    );
    log.info({
      req: { headers: { authorization: "Bearer abc", cookie: "sessao=xyz" }, body: { amount: 1 } },
      usuario: { email: "ana@exemplo.com", token: "t0k3n" },
    });
    const output = lines.join("");
    for (const forbidden of ["Bearer abc", "sessao=xyz", "ana@exemplo.com", "t0k3n", '"amount"']) {
      expect(output).not.toContain(forbidden);
    }
  });
});

describe("configuração", () => {
  it("recusa configuração inválida na subida", () => {
    expect(() => readEnv({ PORT: "abc" })).toThrow(/PORT/);
  });

  it("em produção não sobe com o envio de e-mail de desenvolvimento (D-14)", () => {
    const base = { ...process.env, NODE_ENV: "production" };
    expect(() => readEnv({ ...base, MAIL_TRANSPORT: "console" })).toThrow(/MAIL_TRANSPORT/);
    expect(() => readEnv({ ...base, MAIL_TRANSPORT: "memory" })).toThrow(/MAIL_TRANSPORT/);
  });

  it("com o Resend exige a chave e o remetente; vazio conta como não preenchido (D-14)", () => {
    const base = { ...process.env, NODE_ENV: "production", MAIL_TRANSPORT: "resend" };
    expect(() => readEnv({ ...base, RESEND_API_KEY: "", EMAIL_FROM: "" })).toThrow(
      /RESEND_API_KEY/,
    );
    expect(() => readEnv({ ...base, RESEND_API_KEY: "re_teste" })).toThrow(/RESEND_API_KEY/);
    const env = readEnv({ ...base, RESEND_API_KEY: "re_teste", EMAIL_FROM: "Rumo <oi@rumo.test>" });
    expect(env.MAIL_TRANSPORT).toBe("resend");
    // Fora de produção, sem chave, continua no terminal.
    expect(
      readEnv({ ...process.env, MAIL_TRANSPORT: "console", RESEND_API_KEY: "" }),
    ).toMatchObject({
      MAIL_TRANSPORT: "console",
      RESEND_API_KEY: undefined,
    });
  });
});
