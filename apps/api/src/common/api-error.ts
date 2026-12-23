import { HttpException } from "@nestjs/common";

/**
 * Erro com código e mensagem próprios, no formato único da API (`{ code, message }`).
 * A mensagem é para a pessoa: sempre em português.
 */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    readonly userMessage: string,
    readonly retryAfterSeconds?: number,
    /** Campos a mais na resposta, além de `code` e `message`. */
    readonly extra?: Readonly<Record<string, string>>,
  ) {
    super(code, status);
  }
}
