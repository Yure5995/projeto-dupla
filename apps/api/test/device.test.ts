import { describe, expect, it } from "vitest";

import { AccessTokens } from "../src/auth/access-tokens";
import { describeDevice } from "../src/auth/device";

describe("nome do aparelho", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0",
      "Edge no Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
      "Safari no Mac",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
      "Chrome no Android",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox no Linux"],
    ["curl/8.0", "Aparelho desconhecido"],
    [undefined, "Aparelho desconhecido"],
  ])("%s → %s", (ua, expected) => {
    expect(describeDevice(ua)).toBe(expected);
  });
});

describe("token de acesso", () => {
  const tokens = new AccessTokens(Buffer.alloc(32, 7));

  it("vale 15 minutos", () => {
    const { token, expiresAt } = tokens.sign("s", "u", 0);
    expect(expiresAt.getTime()).toBe(15 * 60_000);
    expect(tokens.verify(token, 14 * 60_000).ok).toBe(true);
    expect(tokens.verify(token, 15 * 60_000)).toEqual({ ok: false, reason: "expired" });
  });

  it("recusa token adulterado ou assinado com outra chave", () => {
    const { token } = tokens.sign("s", "u");
    const [prefix, body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sid: "s", uid: "outro", exp: 9e9 })).toString(
      "base64url",
    );
    expect(tokens.verify(`${prefix}.${forged}.${sig}`).ok).toBe(false);
    expect(new AccessTokens(Buffer.alloc(32, 8)).verify(token).ok).toBe(false);
    expect(tokens.verify(`${prefix}.${body}`).ok).toBe(false);
  });

  it("exige chave de 32 bytes ou mais", () => {
    expect(() => new AccessTokens(Buffer.alloc(16))).toThrow(/32 bytes/);
  });
});
