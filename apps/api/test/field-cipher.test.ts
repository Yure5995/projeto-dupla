import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { FieldCipher, normalizeEmail } from "../src/common/crypto/field-cipher";

const key = () => randomBytes(32);

describe("criptografia de campos (RNF-SEG-02)", () => {
  const k1 = key();
  const k2 = key();
  const index = key();
  const cipher = new FieldCipher(new Map([[1, k1]]), 1, index);

  it("cifra e decifra", () => {
    const sealed = cipher.encrypt("ana@exemplo.com", "users.email");
    expect(Buffer.from(sealed).toString("utf8")).not.toContain("ana@exemplo.com");
    expect(cipher.decrypt(sealed, "users.email")).toBe("ana@exemplo.com");
  });

  it("o mesmo texto vira cifras diferentes a cada vez", () => {
    expect(Buffer.from(cipher.encrypt("x", "c")).equals(cipher.encrypt("x", "c"))).toBe(false);
  });

  it("recusa valor alterado", () => {
    const sealed = cipher.encrypt("ana@exemplo.com", "users.email");
    sealed[sealed.length - 1]! ^= 1;
    expect(() => cipher.decrypt(sealed, "users.email")).toThrow();
  });

  it("valor copiado para outra coluna não abre", () => {
    const sealed = cipher.encrypt("segredo", "users.email");
    expect(() => cipher.decrypt(sealed, "users.phone")).toThrow();
  });

  it("troca de chave: o antigo continua abrindo e é marcado para cifrar de novo", () => {
    const old = cipher.encrypt("antigo", "c");
    const rotated = new FieldCipher(
      new Map([
        [1, k1],
        [2, k2],
      ]),
      2,
      index,
    );
    expect(rotated.decrypt(old, "c")).toBe("antigo");
    expect(rotated.needsRotation(old)).toBe(true);
    const fresh = rotated.encrypt("novo", "c");
    expect(fresh[0]).toBe(2);
    expect(rotated.needsRotation(fresh)).toBe(false);
  });

  it("chave errada não abre", () => {
    const other = new FieldCipher(new Map([[1, key()]]), 1, index);
    expect(() => other.decrypt(cipher.encrypt("x", "c"), "c")).toThrow();
  });

  it("índice cego: igual para o mesmo e-mail normalizado, diferente entre contextos", () => {
    const a = cipher.blindIndex(normalizeEmail("  Ana@Exemplo.COM "), "users.email");
    const b = cipher.blindIndex(normalizeEmail("ana@exemplo.com"), "users.email");
    expect(Buffer.from(a).equals(b)).toBe(true);
    expect(Buffer.from(a).equals(cipher.blindIndex("ana@exemplo.com", "outro"))).toBe(false);
  });

  it("lê as chaves do ambiente e recusa chave de tamanho errado", () => {
    const env = {
      DATA_ENCRYPTION_KEYS: `1:${k1.toString("base64")}, 2:${k2.toString("base64")}`,
      DATA_ENCRYPTION_CURRENT_KEY: 2,
      BLIND_INDEX_KEY: index.toString("base64"),
    };
    expect(FieldCipher.fromEnv(env).encrypt("x", "c")[0]).toBe(2);
    expect(() => FieldCipher.fromEnv({ ...env, DATA_ENCRYPTION_KEYS: "1:curta" })).toThrow(
      /32 bytes/,
    );
    expect(() => FieldCipher.fromEnv({ ...env, DATA_ENCRYPTION_CURRENT_KEY: 3 })).toThrow();
  });
});
