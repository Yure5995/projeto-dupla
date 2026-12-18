import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { MAX_STATEMENT_LINES } from "./statement";
import { IMPORT_TEXTS as T } from "./imports.texts";

// Os campos do envio chegam como texto no formulário (multipart), junto com o arquivo.
const Column = z.coerce
  .number()
  .int(T.invalidColumn)
  .min(0, T.invalidColumn)
  .max(199, T.invalidColumn);
const Flag = z.enum(["true", "false"]).transform((value) => value === "true");

/**
 * Enviar um extrato (RF-LAN-03). O formato sai do conteúdo do arquivo, nunca do nome (RNF-SEG-23).
 * Para CSV, a pessoa diz quais colunas são data, valor e descrição (contadas a partir de 0).
 */
export const UploadFields = z.strictObject({
  accountId: z.uuid(),
  dateColumn: Column.optional(),
  amountColumn: Column.optional(),
  descriptionColumn: Column.optional(),
  hasHeader: Flag.optional(),
  delimiter: z.enum([";", ",", "\t"]).optional(),
  dateFormat: z.enum(["dmy", "ymd", "mdy"]).optional(),
  decimalSeparator: z.enum([",", "."]).optional(),
});

export const ImportIdParam = z.strictObject({ id: z.uuid() });

/**
 * Confirmar a prévia: cria os lançamentos. `version` vem da prévia (RNF-DAD-09).
 * `exclude` são os números (`lines[].number`) das linhas que a pessoa desmarcou.
 * `categories` são as correções da pessoa (RF-LAN-04): `categoryId: null` deixa a linha sem categoria.
 * Linha sem correção entra com a categoria sugerida na prévia.
 */
export const ConfirmImportBody = z.strictObject({
  version: z.int().min(1),
  exclude: z
    .array(z.int().min(1))
    .max(MAX_STATEMENT_LINES)
    .refine((list) => new Set(list).size === list.length, { message: T.repeatedLine })
    .optional(),
  categories: z
    .array(z.strictObject({ number: z.int().min(1), categoryId: z.uuid().nullable() }))
    .max(MAX_STATEMENT_LINES)
    .refine((list) => new Set(list.map((c) => c.number)).size === list.length, {
      message: T.repeatedLine,
    })
    .optional(),
});

export class UploadFieldsDto extends createZodDto(UploadFields) {}
export class ImportIdDto extends createZodDto(ImportIdParam) {}
export class ConfirmImportDto extends createZodDto(ConfirmImportBody) {}

export type UploadInput = z.infer<typeof UploadFields>;
export type ConfirmInput = z.infer<typeof ConfirmImportBody>;
