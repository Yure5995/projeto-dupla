import "reflect-metadata";

import { randomInt } from "node:crypto";

import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AppModule } from "../../src/app.module";
import { readEnv } from "../../src/config/env";
import { PrismaService } from "../../src/database/prisma.service";
import { Mailer, MemoryMailer } from "../../src/mail/mailer";
import { setupApp } from "../../src/setup-app";
import { freshCpf } from "./cpf";

// Ajudantes para os testes de integração da API (M0-13, RNF-QUA-03). O banco é o PGlite do global-setup.
// Uso: `const t = await startTestApp(); const ana = await t.signIn("ana");` e depois `ana.get("/v1/me")`.

const CONSENT = { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true };

let counter = 0;

/** E-mail novo a cada chamada, para os testes não dividirem conta. */
export const freshEmail = (label = "pessoa") => `${label}${++counter}-${Date.now()}@exemplo.com`;

/**
 * IP novo a cada chamada, para os limites por IP não atrapalharem os testes. Cada arquivo de teste começa de
 * um ponto sorteado na faixa 10.0.0.0/8: o limite de códigos por IP e por dia fica no banco, que é o mesmo
 * para todos os arquivos, e com o mesmo ponto de partida os arquivos repetiam os mesmos IPs.
 */
const ipStart = randomInt(0, 2 ** 24 - 1_000_000);
export const freshIp = () => {
  const n = ipStart + ++counter;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
};

export interface TestUser {
  id: string;
  email: string;
  /** CPF fictício do cadastro, só os números. */
  cpf: string;
  /** Cabeçalho `Cookie` com a sessão desta pessoa. */
  cookie: string;
  get(url: string): request.Test;
  post(url: string): request.Test;
  put(url: string): request.Test;
  patch(url: string): request.Test;
  del(url: string): request.Test;
}

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  mailer: MemoryMailer;
  /** Requisição sem login. Rotas que mudam algo precisam do `X-Requested-With` (proteção de CSRF). */
  http(): ReturnType<typeof request>;
  /** Cria uma conta nova e entra nela pelo código de uso único. */
  signIn(label?: string): Promise<TestUser>;
  close(): Promise<void>;
}

export async function startTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  setupApp(app, readEnv());
  await app.init();
  const prisma = moduleRef.get(PrismaService);
  const mailer = moduleRef.get(Mailer) as MemoryMailer;
  const http = () => request(app.getHttpServer());

  const as = (cookie: string) => ({
    get: (url: string) => http().get(url).set("Cookie", cookie),
    post: (url: string) =>
      http()
        .post(url)
        .set("X-Requested-With", "rumo")
        .set("X-Forwarded-For", freshIp())
        .set("Cookie", cookie),
    put: (url: string) =>
      http()
        .put(url)
        .set("X-Requested-With", "rumo")
        .set("X-Forwarded-For", freshIp())
        .set("Cookie", cookie),
    patch: (url: string) =>
      http()
        .patch(url)
        .set("X-Requested-With", "rumo")
        .set("X-Forwarded-For", freshIp())
        .set("Cookie", cookie),
    del: (url: string) =>
      http()
        .delete(url)
        .set("X-Requested-With", "rumo")
        .set("X-Forwarded-For", freshIp())
        .set("Cookie", cookie),
  });

  async function signIn(label = "pessoa"): Promise<TestUser> {
    const email = freshEmail(label);
    const cpf = freshCpf();
    const anonymous = as("");
    // O limite de "um código por minuto" vale por e-mail; aqui cada pessoa é nova.
    const code = await anonymous.post("/v1/auth/code").send({ email });
    if (code.status !== 202) throw new Error(`POST /v1/auth/code respondeu ${code.status}`);
    const verify = await anonymous.post("/v1/auth/verify").send({
      email,
      code: mailer.lastCodeFor(email),
      rememberDevice: true,
      consent: CONSENT,
      cpf,
    });
    if (verify.status !== 200) throw new Error(`POST /v1/auth/verify respondeu ${verify.status}`);
    const raw = verify.headers["set-cookie"] as unknown as string[];
    const cookie = raw.map((line) => line.split(";")[0]).join("; ");
    const client = as(cookie);
    const me = await client.get("/v1/me");
    return { id: me.body.id as string, email, cpf, cookie, ...client };
  }

  return { app, prisma, mailer, http, signIn, close: () => app.close() };
}
