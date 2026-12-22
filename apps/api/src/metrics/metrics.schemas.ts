import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { METRICS_TEXTS as T } from "./metrics.texts";

/** Quantas turmas (semanas de cadastro) e quantos meses, contando a atual e o atual. */
export const MetricsQuery = z.strictObject({
  cohorts: z.coerce
    .number()
    .int(T.invalidCohorts)
    .min(1, T.invalidCohorts)
    .max(26, T.invalidCohorts)
    .optional(),
  months: z.coerce
    .number()
    .int(T.invalidMonths)
    .min(1, T.invalidMonths)
    .max(12, T.invalidMonths)
    .optional(),
});

export class MetricsQueryDto extends createZodDto(MetricsQuery) {}
