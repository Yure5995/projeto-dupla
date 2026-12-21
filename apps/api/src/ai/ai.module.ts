import { Global, Module } from "@nestjs/common";

import { readEnv } from "../config/env";
import { AiBudgetService } from "./ai-budget.service";
import { AI_CLIENT_OPTIONS, AiClient, type AiClientOptions } from "./ai-client.service";
import { AiProvider, FakeAiProvider, OffAiProvider } from "./ai-provider";

/**
 * Cliente da IA (M5-02). `AI_PROVIDER=off` (padrão) não manda nada; nos testes (`NODE_ENV=test`) e com `fake`, o provedor falso. O
 * provedor de verdade entra aqui depois da D-18, com a chave só no cofre da hospedagem.
 */
@Global()
@Module({
  providers: [
    {
      provide: AiProvider,
      useFactory: (): AiProvider => {
        const env = readEnv();
        // Nos testes, sempre o falso: nenhum teste chama a IA de verdade.
        return env.NODE_ENV === "test" || env.AI_PROVIDER === "fake"
          ? new FakeAiProvider()
          : new OffAiProvider();
      },
    },
    {
      provide: AI_CLIENT_OPTIONS,
      useFactory: (): AiClientOptions => {
        const env = readEnv();
        return {
          dailyCapMicros: BigInt(env.AI_DAILY_BUDGET_CENTS) * 10_000n,
          userDailyCapMicros: BigInt(env.AI_USER_DAILY_BUDGET_CENTS) * 10_000n,
          timeoutMs: env.AI_TIMEOUT_MS,
        };
      },
    },
    AiBudgetService,
    AiClient,
  ],
  exports: [AiClient, AiProvider],
})
export class AiModule {}
