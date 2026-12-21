import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// App autenticador (TOTP, RFC 6238) só com o `node:crypto`: SHA-1, 6 números, 30 segundos. São os valores que
// todo app autenticador entende sem configurar nada.

export const TOTP_STEP_SECONDS = 30;
const DIGITS = 6;
/** Um intervalo para cada lado: aceita relógio até 30 s adiantado ou atrasado. */
const TOLERANCE_STEPS = 1;
/** 160 bits, o tamanho que a RFC 4226 recomenda. */
const SECRET_BYTES = 20;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error("Segredo fora do formato base32.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(SECRET_BYTES));

export const totpStep = (now = Date.now()) => Math.floor(now / 1000 / TOTP_STEP_SECONDS);

/** O código de um intervalo (RFC 4226, seção 5.3). */
export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return (number % 10 ** DIGITS).toString().padStart(DIGITS, "0");
}

/**
 * O intervalo do código, ou `null` se ele não vale. Só serve um intervalo depois do último aceito, então cada
 * código vale uma vez. Compara sempre todos, em tempo constante.
 */
export function matchTotp(
  secret: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): number | null {
  const given = Buffer.from(code);
  const current = totpStep(now);
  let matched: number | null = null;
  for (let step = current - TOLERANCE_STEPS; step <= current + TOLERANCE_STEPS; step += 1) {
    const expected = Buffer.from(totpCode(secret, step));
    const same = given.length === expected.length && timingSafeEqual(given, expected);
    if (same && (lastStep === null || step > lastStep)) matched = step;
  }
  return matched;
}

/** Endereço que o app autenticador lê no QR code. Leva o segredo: só sai na tela de cadastro. */
export function otpauthUrl(secret: string, issuer: string, account: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${TOTP_STEP_SECONDS}`;
}
