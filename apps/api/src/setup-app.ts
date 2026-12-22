import { type INestApplication, RequestMethod } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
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

  // Cabeçalhos de segurança em toda resposta (RNF-SEG-22).
  const docsOpen = env.NODE_ENV !== "production";
  app.use(securityHeaders(docsOpen));

  // Tudo sob /v1, menos o /health (RNF-API-01).
  app.setGlobalPrefix("v1", { exclude: [{ path: "health", method: RequestMethod.GET }] });

  // Só as origens da lista podem chamar a API (RNF-SEG-21).
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });

  // Documentação em /docs, /docs-json e /docs-yaml, gerada dos schemas. Só fora de produção (RNF-API-02).
  if (docsOpen) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().setTitle("Rumo API").setVersion("1").build(),
    );
    SwaggerModule.setup("docs", app, cleanupOpenApiDoc(document));
  }
}

/** Mesmos valores da web (`apps/web/next.config.ts`): HSTS de um ano e nada de abrir a API dentro de outra página. */
const sharedHelmetOptions = {
  strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
  xFrameOptions: { action: "deny" },
} as const;

/**
 * A API só devolve JSON, então o CSP não libera nada. A página do Swagger (`/docs`) precisa
 * dos próprios scripts, estilos e imagens, e fica com o CSP padrão do helmet sem o
 * `https:` de estilos e fontes: só o mesmo endereço, e nenhuma página pode abrir a dela dentro de outra.
 */
function securityHeaders(
  docsOpen: boolean,
): (req: Request, res: Response, next: NextFunction) => void {
  const forApi = helmet({
    ...sharedHelmetOptions,
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        "default-src": ["'none'"],
        "base-uri": ["'none'"],
        "form-action": ["'none'"],
        "frame-ancestors": ["'none'"],
      },
    },
  });
  const forDocs = helmet({
    ...sharedHelmetOptions,
    contentSecurityPolicy: {
      directives: {
        "style-src": ["'self'", "'unsafe-inline'"],
        "font-src": ["'self'", "data:"],
        "frame-ancestors": ["'none'"],
      },
    },
  });
  return (req, res, next) => {
    const isDocs = docsOpen && (req.path === "/docs" || req.path.startsWith("/docs/"));
    if (isDocs) forDocs(req, res, next);
    else forApi(req, res, next);
  };
}
