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

import type { CampoComErro, RespostaDeErro } from "./erro";

const CODIGOS: Record<number, string> = {
  400: "requisicao_invalida",
  401: "nao_autenticado",
  403: "sem_permissao",
  404: "nao_encontrado",
  409: "conflito",
  413: "muito_grande",
  429: "muitas_requisicoes",
};

const MENSAGENS: Record<number, string> = {
  400: "Alguns dados não estão certos.",
  401: "Entre na sua conta para continuar.",
  403: "Você não tem acesso a isso.",
  404: "Não encontramos o que você procurou.",
  409: "Isso mudou enquanto você editava. Atualize e tente de novo.",
  413: "O arquivo é grande demais.",
  429: "Muitas tentativas. Espere um pouco e tente de novo.",
  500: "Algo deu errado do nosso lado. Tente de novo em instantes.",
};

/** Converte qualquer erro no formato `RespostaDeErro`, sem vazar detalhes internos. */
@Catch()
export class FiltroDeErros implements ExceptionFilter {
  private readonly logger = new Logger(FiltroDeErros.name);

  catch(erro: unknown, host: ArgumentsHost): void {
    const resposta = host.switchToHttp().getResponse<Response>();
    const status =
      erro instanceof HttpException ? erro.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const corpo: RespostaDeErro = {
      codigo: CODIGOS[status] ?? (status >= 500 ? "erro_interno" : "erro"),
      mensagem: MENSAGENS[status] ?? MENSAGENS[500]!,
    };

    if (erro instanceof ZodValidationException) {
      const zodError = erro.getZodError();
      if (zodError instanceof ZodError) {
        corpo.codigo = "dados_invalidos";
        corpo.campos = zodError.issues.map((i): CampoComErro => ({
          campo: i.path.join("."),
          mensagem: i.message,
        }));
      }
    } else if (erro instanceof ThrottlerException) {
      resposta.setHeader("Retry-After", "60");
    }

    if (status >= 500) {
      // Só o tipo e a pilha; nunca o corpo da requisição (RNF-SEG-39).
      this.logger.error(erro instanceof Error ? erro.stack : String(erro));
    }

    resposta.status(status).json(corpo);
  }
}
