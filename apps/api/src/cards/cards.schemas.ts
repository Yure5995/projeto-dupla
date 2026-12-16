import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** Limite em centavos, de zero a R$ 9.999.999.999,99 (o banco recusa negativo). */
const Limit = z.int().min(0).max(999_999_999_999);
const Name = z.string().trim().min(1, "Dê um nome para o cartão").max(80);
/** Dia 29, 30 ou 31 em mês mais curto vira o último dia do mês (regra do M1-01). */
const Day = z.int().min(1).max(31);

/** Cartão = conta do tipo `credit_card` com limite, fechamento e vencimento (RF-CAR-01). */
export const CreateCardBody = z.strictObject({
  name: Name,
  creditLimit: Limit,
  closingDay: Day,
  dueDay: Day,
});

/** Mudar nome, limite, dias, ou arquivar. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateCardBody = z.strictObject({
  version: z.int().min(1),
  name: Name.optional(),
  creditLimit: Limit.optional(),
  closingDay: Day.optional(),
  dueDay: Day.optional(),
  archived: z.boolean().optional(),
});

export const ListCardsQuery = z.strictObject({
  /** `true` traz também os arquivados. */
  includeArchived: z.enum(["true", "false"]).optional(),
});

export const CardIdParam = z.strictObject({ id: z.uuid() });

export class CreateCardDto extends createZodDto(CreateCardBody) {}
export class UpdateCardDto extends createZodDto(UpdateCardBody) {}
export class ListCardsDto extends createZodDto(ListCardsQuery) {}
export class CardIdDto extends createZodDto(CardIdParam) {}

export interface CardView {
  /** O id da conta do cartão: é ele que a compra no cartão (M2-09) e a fatura usam. */
  id: string;
  name: string;
  /** Centavos. O limite disponível (limite − parcelas em aberto) é do M2-10. */
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  archived: boolean;
  version: number;
}
