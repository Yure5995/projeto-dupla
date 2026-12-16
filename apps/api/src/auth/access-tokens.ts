import { createHmac, timingSafeEqual } from "node:crypto";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export interface AccessClaims {
  sid: string;
  uid: string;
  exp: number;
}

export type VerifyResult =
  { ok: true; claims: AccessClaims } | { ok: false; reason: "invalid" | "expired" };

const PREFIX = "v1.";

/**
 * Token de acesso curto (RNF-SEG-20): `v1.<dados>.<assinatura>`, assinado com HMAC-SHA256.
 * Leva só os ids da sessão e da pessoa, nunca dados pessoais. A sessão ainda é conferida no banco a cada chamada,
 * então "sair" vale na hora, sem esperar os 15 minutos.
 */
export class AccessTokens {
  constructor(private readonly key: Buffer) {
    if (key.length < 32) throw new Error("SESSION_TOKEN_KEY precisa ter 32 bytes ou mais.");
  }

  static fromBase64(value: string): AccessTokens {
    return new AccessTokens(Buffer.from(value, "base64"));
  }

  sign(sid: string, uid: string, now = Date.now()): { token: string; expiresAt: Date } {
    const exp = Math.floor(now / 1000) + ACCESS_TOKEN_TTL_SECONDS;
    const body = Buffer.from(JSON.stringify({ sid, uid, exp } satisfies AccessClaims)).toString(
      "base64url",
    );
    return { token: `${PREFIX}${body}.${this.signature(body)}`, expiresAt: new Date(exp * 1000) };
  }

  verify(token: string, now = Date.now()): VerifyResult {
    if (!token.startsWith(PREFIX)) return { ok: false, reason: "invalid" };
    const [body, signature, extra] = token.slice(PREFIX.length).split(".");
    if (!body || !signature || extra !== undefined) return { ok: false, reason: "invalid" };

    const expected = Buffer.from(this.signature(body));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given))
      return { ok: false, reason: "invalid" };

    let claims: AccessClaims;
    try {
      claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AccessClaims;
    } catch {
      return { ok: false, reason: "invalid" };
    }
    if (
      typeof claims.sid !== "string" ||
      typeof claims.uid !== "string" ||
      typeof claims.exp !== "number"
    ) {
      return { ok: false, reason: "invalid" };
    }
    if (claims.exp * 1000 <= now) return { ok: false, reason: "expired" };
    return { ok: true, claims };
  }

  private signature(body: string): string {
    return createHmac("sha256", this.key).update(`${PREFIX}${body}`).digest("base64url");
  }
}
