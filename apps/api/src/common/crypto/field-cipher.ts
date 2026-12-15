import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

import type { Env } from "../../config/env";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES;

/** Formato que o Prisma usa para colunas `Bytes`. */
export type Bytes = Uint8Array<ArrayBuffer>;

function toBytes(buffer: Buffer): Bytes {
  return new Uint8Array(buffer);
}

/**
 * Criptografia de campos sensíveis na aplicação (RNF-SEG-02): AES-256-GCM.
 *
 * Formato salvo: [1 byte versão da chave][12 bytes IV][16 bytes tag][texto cifrado].
 * A versão permite trocar de chave (rotação): o novo vai com a chave atual, o antigo continua abrindo.
 * O `context` (ex.: "users.email") entra como dado autenticado: um valor copiado para outra coluna não abre.
 */
export class FieldCipher {
  constructor(
    private readonly keys: ReadonlyMap<number, Buffer>,
    private readonly currentVersion: number,
    private readonly blindIndexKey: Buffer,
  ) {
    for (const [version, key] of keys) {
      if (key.length !== KEY_BYTES) throw new Error(`Chave ${version} precisa ter 32 bytes.`);
    }
    if (!keys.has(currentVersion)) throw new Error(`Chave atual ${currentVersion} não existe.`);
    if (blindIndexKey.length !== KEY_BYTES)
      throw new Error("Chave do índice cego precisa ter 32 bytes.");
  }

  static fromEnv(
    env: Pick<Env, "DATA_ENCRYPTION_KEYS" | "DATA_ENCRYPTION_CURRENT_KEY" | "BLIND_INDEX_KEY">,
  ): FieldCipher {
    const keys = new Map<number, Buffer>();
    for (const entry of env.DATA_ENCRYPTION_KEYS.split(",")) {
      const [version, base64] = entry.trim().split(":");
      const parsed = Number(version);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 255 || !base64) {
        throw new Error("DATA_ENCRYPTION_KEYS fora do formato versão:base64.");
      }
      keys.set(parsed, Buffer.from(base64, "base64"));
    }
    return new FieldCipher(
      keys,
      env.DATA_ENCRYPTION_CURRENT_KEY,
      Buffer.from(env.BLIND_INDEX_KEY, "base64"),
    );
  }

  encrypt(plaintext: string, context: string): Bytes {
    const key = this.keys.get(this.currentVersion)!;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(Buffer.from(context, "utf8"));
    const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return toBytes(Buffer.concat([Buffer.of(this.currentVersion), iv, cipher.getAuthTag(), body]));
  }

  decrypt(payload: Uint8Array, context: string): string {
    const data = Buffer.from(payload);
    if (data.length < HEADER_BYTES) throw new Error("Valor cifrado inválido.");
    const key = this.keys.get(data[0]!);
    if (!key) throw new Error("Valor cifrado com chave desconhecida.");
    const iv = data.subarray(1, 1 + IV_BYTES);
    const tag = data.subarray(1 + IV_BYTES, HEADER_BYTES);
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data.subarray(HEADER_BYTES)), decipher.final()]).toString(
      "utf8",
    );
  }

  /** Verdadeiro quando o valor foi cifrado com uma chave antiga e deve ser cifrado de novo. */
  needsRotation(payload: Uint8Array): boolean {
    return payload[0] !== this.currentVersion;
  }

  /** Índice cego: mesmo valor gera o mesmo hash, para buscar e garantir unicidade sem decifrar. */
  blindIndex(value: string, context: string): Bytes {
    return toBytes(
      createHmac("sha256", this.blindIndexKey).update(`${context}\0${value}`, "utf8").digest(),
    );
  }
}

/** E-mail na forma usada para cifrar e buscar: sem espaços nas pontas, minúsculo, Unicode normalizado. */
export function normalizeEmail(email: string): string {
  return email.trim().normalize("NFC").toLowerCase();
}
