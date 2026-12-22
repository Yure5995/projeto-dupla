import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { AI_TEXTS as T } from "./ai.texts";

/**
 * Um erro só para a pessoa, seja qual for o motivo (desligado, teto do dia, provedor fora, demora):
 * a tela mostra "assistente fora do ar" (M5-06). O motivo fica no log.
 */
export const AiErrors = {
  unavailable: () =>
    new ApiError(HttpStatus.SERVICE_UNAVAILABLE, "assistant_unavailable", T.unavailable),
};
