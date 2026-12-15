import { type INestApplication, RequestMethod } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";

import type { Env } from "./config/env";

/** Configuração comum à API de verdade e aos testes, para os dois se comportarem igual. */
export function setupApp(app: INestApplication, env: Env): void {
  // Não conta para quem chama que a API roda em Express.
  const express = app.getHttpAdapter().getInstance() as {
    disable(name: string): void;
    set(name: string, value: unknown): void;
  };
  express.disable("x-powered-by");
  // Atrás do proxy da hospedagem, o IP da pessoa vem no X-Forwarded-For. Sem isso, todos teriam o mesmo IP nos limites.
  if (env.TRUST_PROXY > 0) express.set("trust proxy", env.TRUST_PROXY);

  // Tudo sob /v1, menos o /health (RNF-API-01).
  app.setGlobalPrefix("v1", { exclude: [{ path: "health", method: RequestMethod.GET }] });

  // Só as origens da lista podem chamar a API (RNF-SEG-21).
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });

  // Documentação em /docs, gerada dos schemas (RNF-API-02).
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("Rumo API").setVersion("1").build(),
  );
  SwaggerModule.setup("docs", app, cleanupOpenApiDoc(document));
}
