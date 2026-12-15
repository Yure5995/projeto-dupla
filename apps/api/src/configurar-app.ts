import { type INestApplication, RequestMethod } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";

import type { Ambiente } from "./config/ambiente";

/** Configuração comum à API de verdade e aos testes, para os dois se comportarem igual. */
export function configurarApp(app: INestApplication, ambiente: Ambiente): void {
  // Não conta para quem chama que a API roda em Express.
  (app.getHttpAdapter().getInstance() as { disable(nome: string): void }).disable("x-powered-by");

  // Tudo sob /v1, menos o /health (RNF-API-01).
  app.setGlobalPrefix("v1", { exclude: [{ path: "health", method: RequestMethod.GET }] });

  // Só as origens da lista podem chamar a API (RNF-SEG-21).
  app.enableCors({ origin: ambiente.CORS_ORIGENS, credentials: true });

  // Documentação em /docs, gerada dos schemas (RNF-API-02).
  const documento = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("Rumo API").setVersion("1").build(),
  );
  SwaggerModule.setup("docs", app, cleanupOpenApiDoc(documento));
}
