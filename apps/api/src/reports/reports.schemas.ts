import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { REPORT_TEXTS as T } from "./reports.texts";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, T.invalidMonth);

/**
 * Um filtro que aceita um ou vários ids: `?tagId=a` ou `?tagId=a&tagId=b`. Id repetido conta uma vez.
 */
const Ids = z
  .preprocess(
    (value) => (value === undefined || Array.isArray(value) ? value : [value]),
    z.array(z.uuid(T.invalidId)).max(50, T.tooManyIds),
  )
  .transform((ids) => [...new Set(ids)])
  .optional();

export const ReportMonthParam = z.strictObject({ month: Month });

/**
 * Filtros dos relatórios (RF-REL-06). O período é o mês da rota: os 12 meses e a comparação terminam
 * nele. Dentro de um filtro vale qualquer um dos ids; filtros diferentes valem juntos.
 * Conta e cartão olham onde o dinheiro mexeu: com os dois, vale o lançamento em qualquer um deles.
 */
export const ReportQuery = z.strictObject({
  accountId: Ids,
  cardId: Ids,
  categoryId: Ids,
  tagId: Ids,
});

export class ReportMonthDto extends createZodDto(ReportMonthParam) {}
export class ReportQueryDto extends createZodDto(ReportQuery) {}
