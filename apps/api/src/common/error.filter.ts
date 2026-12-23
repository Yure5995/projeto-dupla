import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import type { Response } from "express";
import { ZodValidationException } from "nestjs-zod";
import { ZodError } from "zod";

import { readEnv } from "../config/env";
import { ApiError } from "./api-error";
import type { ErrorResponse, FieldError } from "./error";
import { scrubForLog } from "./log-scrub";

const CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "payload_too_large",
  429: "too_many_requests",
};

// Textos para a pessoa: sempre em português.
const MESSAGES: Record<number, string> = {
  400: "Alguns dados não estão certos.",
  401: "Entre na sua conta para continuar.",
  403: "Você não tem acesso a isso.",
  404: "Não encontramos o que você procurou.",
  409: "Isso mudou enquanto você editava. Atualize e tente de novo.",
  413: "O arquivo é grande demais.",
  429: "Muitas tentativas. Espere um pouco e tente de novo.",
  500: "Algo deu errado do nosso lado. Tente de novo em instantes.",
};

// O arquivo enviado tem a frase de cima; aqui é o corpo comum de um pedido.
const BODY_TOO_LARGE = "O que você enviou é grande demais.";

/** O leitor do corpo (`body-parser`) recusa o pedido grande antes do Nest, com um erro que não é `HttpException`. */
function isBodyTooLarge(error: unknown): boolean {
  const type = error instanceof Error && "type" in error ? error.type : undefined;
  return type === "entity.too.large" || type === "parameters.too.many";
}

/** Converte qualquer erro no formato `ErrorResponse`, sem vazar detalhes internos. */
@Catch()
export class AllErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllErrorsFilter.name);
  // Monitoramento opcional (RNF-OPE-03): sem ERROR_REPORT_URL, nada sai da API.
  private readonly reportUrl = readEnv().ERROR_REPORT_URL;

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const bodyTooLarge = isBodyTooLarge(error);
    const status = bodyTooLarge
      ? HttpStatus.PAYLOAD_TOO_LARGE
      : error instanceof HttpException
        ? error.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body: ErrorResponse = {
      code: CODES[status] ?? (status >= 500 ? "internal_error" : "error"),
      message: MESSAGES[status] ?? MESSAGES[500]!,
    };

    if (bodyTooLarge) {
      body.message = BODY_TOO_LARGE;
    } else if (error instanceof ApiError) {
      body.code = error.code;
      body.message = error.userMessage;
      Object.assign(body, error.extra);
      if (error.retryAfterSeconds !== undefined) {
        response.setHeader("Retry-After", String(error.retryAfterSeconds));
      }
    } else if (error instanceof ZodValidationException) {
      const zodError = error.getZodError();
      if (zodError instanceof ZodError) {
        body.code = "validation_failed";
        body.fields = zodError.issues.map((i): FieldError => ({
          field: i.path.join("."),
          message: i.message,
        }));
      }
    } else if (error instanceof ThrottlerException) {
      response.setHeader("Retry-After", "60");
    }

    if (status >= 500) {
      // Só o tipo e a pilha; nunca o corpo da requisição (RNF-SEG-39).
      this.logger.error(
        scrubForLog(error instanceof Error ? (error.stack ?? error.message) : String(error)),
      );
      this.report(error, status);
    }

    response.status(status).json(body);
  }

  /**
   * Avisa o monitoramento sem esperar a resposta. Leva só o tipo e a pilha, já sem dado pessoal nem token
   * (M7-14), nunca dados da requisição.
   */
  private report(error: unknown, status: number): void {
    if (!this.reportUrl) return;
    const payload = {
      service: "api",
      status,
      name: error instanceof Error ? error.name : "UnknownError",
      stack: error instanceof Error && error.stack ? scrubForLog(error.stack) : null,
      at: new Date().toISOString(),
    };
    void fetch(this.reportUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3_000),
    }).catch(() => this.logger.warn("Não foi possível avisar o monitoramento de erros."));
  }
}
