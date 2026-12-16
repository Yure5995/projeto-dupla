import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { CASH_FLOW_TEXTS as T } from "./cash-flow.texts";

/** Quantos dias depois de hoje (RF-FLX-01). Sem valor, 30. O mesmo limite do motor. */
export const CashFlowQuery = z.strictObject({
  days: z.coerce
    .number()
    .int(T.invalidDays)
    .min(1, T.invalidDays)
    .max(366, T.invalidDays)
    .optional(),
});

export class CashFlowQueryDto extends createZodDto(CashFlowQuery) {}
