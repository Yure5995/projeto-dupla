import { Cpf } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { PROFILE_TEXTS as T } from "./profile.texts";

const MAX_LENGTH = 80;

/** Espaços em volta saem e os do meio viram um só. Vazio ou `null` apaga o campo. */
const OptionalText = z
  .string()
  .transform((text) => text.normalize("NFC").trim().replace(/\s+/g, " "))
  .pipe(z.string().max(MAX_LENGTH, T.tooLong))
  .transform((text) => (text === "" ? null : text))
  .nullable();

/** Só os campos que mudaram. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateProfileBody = z
  .strictObject({
    version: z.int().min(1),
    name: OptionalText.optional(),
    city: OptionalText.optional(),
  })
  .refine((body) => body.name !== undefined || body.city !== undefined, T.nothingToChange);

export class UpdateProfileDto extends createZodDto(UpdateProfileBody) {}

export class SetCpfDto extends createZodDto(z.strictObject({ cpf: Cpf })) {}

export interface ProfileView {
  name: string | null;
  city: string | null;
  /** CPF mascarado (`***.982.247-**`); `null` em conta antiga que ainda não informou. */
  maskedCpf: string | null;
  version: number;
}
