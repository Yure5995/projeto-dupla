import { z } from "zod";

// Contrato das tags (RF-LAN-09), usado pela API, pelo Swagger e pela web (RNF-API-07).

export const MAX_TAG_NAME = 40;

/** Espaços em volta saem e os do meio viram um só: "  viagem   praia " é "viagem praia". */
export const tagName = (name: string) => name.trim().replace(/\s+/g, " ");
/** Chave que impede duas tags iguais no mesmo espaço: maiúsculas e minúsculas contam igual. */
export const tagKey = (name: string) => tagName(name).normalize("NFC").toLowerCase();

export const TagName = z
  .string()
  .transform(tagName)
  .pipe(
    z.string().min(1, "Dê um nome para a tag").max(MAX_TAG_NAME, `Use até ${MAX_TAG_NAME} letras`),
  );

/** Uma tag nova. */
export const CreateTagBody = z.strictObject({ name: TagName });

/** Renomear. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateTagBody = z.strictObject({ version: z.int().min(1), name: TagName });

/** Tags de um lançamento: no máximo 10, sem repetir. A lista vazia tira todas. */
export const EntryTagIds = z
  .array(z.uuid())
  .max(10, "Use até 10 tags por lançamento")
  .refine((ids) => new Set(ids).size === ids.length, "A mesma tag apareceu duas vezes");

export const Tag = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Lançamentos fora da lixeira com esta tag. */
  entryCount: z.int().min(0),
  version: z.int().min(1),
});
export const TagList = z.object({ items: z.array(Tag) });

export type CreateTagInput = z.infer<typeof CreateTagBody>;
export type UpdateTagInput = z.infer<typeof UpdateTagBody>;
export type TagView = z.infer<typeof Tag>;
export type TagListView = z.infer<typeof TagList>;
