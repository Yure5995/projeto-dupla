import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { ZodValidationPipe } from "nestjs-zod";

import { FiltroDeErros } from "./comum/filtro-de-erros";
import { configurarLogs } from "./comum/logs";
import { lerAmbiente } from "./config/ambiente";
import { SaudeController } from "./saude/saude.controller";

const ambiente = lerAmbiente();

@Module({
  imports: [
    LoggerModule.forRoot(configurarLogs(ambiente)),
    // Limite geral por IP (RNF-API-09). Rotas sensíveis terão limites próprios (RNF-SEG-42).
    ThrottlerModule.forRoot([{ name: "geral", ttl: 60_000, limit: 120 }]),
    // Cada área nova entra aqui, uma linha por módulo, sempre no fim da lista.
  ],
  controllers: [SaudeController],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: FiltroDeErros },
  ],
})
export class AppModule {}
