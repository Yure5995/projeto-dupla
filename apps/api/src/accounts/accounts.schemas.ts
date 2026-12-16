import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** Tipos de conta desta área (RF-CTA-01). Cartão é do M2-08; investimento e bem vêm depois. */
export const CASH_ACCOUNT_KINDS = ["checking", "savings", "cash", "digital_wallet"] as const;
export type CashAccountKind = (typeof CASH_ACCOUNT_KINDS)[number];

/** Centavos inteiros, com sinal (conta corrente pode começar negativa). Limite: R$ 9.999.999.999,99. */
const Cents = z.int().min(-999_999_999_999).max(999_999_999_999);
const Name = z.string().trim().min(1, "Dê um nome para a conta").max(80);

export const CreateAccountBody = z.strictObject({
  kind: z.enum(CASH_ACCOUNT_KINDS),
  name: Name,
  /** Saldo no dia `openingDate`. Vira um lançamento do tipo `opening` (RNF-DAD-01). */
  openingBalance: Cents,
  /** Sem data, vale hoje em São Paulo. */
  openingDate: z.iso.date().optional(),
});

/** Renomear, arquivar ou desarquivar (RF-CTA-05). `version` evita sobrescrever outro aparelho. */
export const UpdateAccountBody = z.strictObject({
  version: z.int().min(1),
  name: Name.optional(),
  archived: z.boolean().optional(),
});

export const ListAccountsQuery = z.strictObject({
  /** `true` traz também as arquivadas, para ver o histórico. */
  includeArchived: z.enum(["true", "false"]).optional(),
});

export const AccountIdParam = z.strictObject({ id: z.uuid() });

export class CreateAccountDto extends createZodDto(CreateAccountBody) {}
export class UpdateAccountDto extends createZodDto(UpdateAccountBody) {}
export class ListAccountsDto extends createZodDto(ListAccountsQuery) {}
export class AccountIdDto extends createZodDto(AccountIdParam) {}

export interface AccountView {
  id: string;
  kind: CashAccountKind;
  name: string;
  /** Saldo em centavos: soma dos movimentos pagos que não estão na lixeira (RNF-DAD-03). */
  balance: number;
  archived: boolean;
  version: number;
}
