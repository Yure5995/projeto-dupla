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

import { ApiError } from "./api-error";
import type { ErrorResponse, FieldError } from "./error";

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

/** Converte qualquer erro no formato `ErrorResponse`, sem vazar detalhes internos. */
@Catch()
export class AllErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllErrorsFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const body: ErrorResponse = {
      code: CODES[status] ?? (status >= 500 ? "internal_error" : "error"),
      message: MESSAGES[status] ?? MESSAGES[500]!,
    };

    if (error instanceof ApiError) {
      body.code = error.code;
      body.message = error.userMessage;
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
      this.logger.error(error instanceof Error ? error.stack : String(error));
    }

    response.status(status).json(body);
  }
}
