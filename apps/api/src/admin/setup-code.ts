import { randomBytes } from "node:crypto";

import type { FieldCipher } from "../common/crypto/field-cipher";
import { base32Encode } from "./totp";

export const SETUP_CODE_TTL_HOURS = 24;

/** 100 bits, em grupos de 4 para ditar por telefone. */
export const newSetupCode = () =>
  base32Encode(randomBytes(15))
    .slice(0, 20)
    .replace(/(.{4})(?=.)/g, "$1-");

/** O hash prende o código à conta. Traço, espaço e minúscula não atrapalham quem digita. */
export const hashSetupCode = (cipher: FieldCipher, userId: string, code: string) =>
  cipher.blindIndex(
    `${userId}:${code.toUpperCase().replace(/[^A-Z0-9]/g, "")}`,
    "admins.setup_code",
  );
