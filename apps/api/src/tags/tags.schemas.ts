import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** Espaços em volta saem e os do meio viram um só: "  viagem   praia " é "viagem praia". */
export const tagName = (name: string) => name.trim().replace(/\s+/g, " ");
/** Chave que impede duas tags iguais no mesmo espaço: maiúsculas e minúsculas contam igual. */
export const tagKey = (name: string) => tagName(name).normalize("NFC").toLowerCase();

const Name = z
  .string()
  .transform(tagName)
  .pipe(z.string().min(1, "Dê um nome para a tag").max(40, "Use até 40 letras"));

/** Uma tag nova (RF-LAN-09). */
export const CreateTagBody = z.strictObject({ name: Name });

/** Renomear. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateTagBody = z.strictObject({ version: z.int().min(1), name: Name });

export const TagIdParam = z.strictObject({ id: z.uuid() });

/** Tags de um lançamento: no máximo 10, sem repetir. A lista vazia tira todas. */
export const EntryTagIds = z
  .array(z.uuid())
  .max(10, "Use até 10 tags por lançamento")
  .refine((ids) => new Set(ids).size === ids.length, "A mesma tag apareceu duas vezes");

export class CreateTagDto extends createZodDto(CreateTagBody) {}
export class UpdateTagDto extends createZodDto(UpdateTagBody) {}
export class TagIdDto extends createZodDto(TagIdParam) {}

export interface TagView {
  id: string;
  name: string;
  /** Lançamentos fora da lixeira com esta tag. */
  entryCount: number;
  version: number;
}
