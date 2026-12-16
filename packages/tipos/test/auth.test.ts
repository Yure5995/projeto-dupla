import { describe, expect, it } from "vitest";
import { Consent, Email, OneTimeCode, VerifyCodeBody } from "../src/index.js";

describe("contrato do login", () => {
  it("normaliza o e-mail e exige código de seis dígitos", () => {
    expect(Email.parse("  Pessoa@Exemplo.COM ")).toBe("pessoa@exemplo.com");
    expect(OneTimeCode.safeParse("12345").success).toBe(false);
    expect(OneTimeCode.safeParse("123456").success).toBe(true);
  });

  it("só aceita o consentimento com as duas versões e a declaração de 18 anos", () => {
    const consent = { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true };
    expect(Consent.parse(consent)).toEqual(consent);
    expect(Consent.safeParse({ ...consent, isAdult: false }).success).toBe(false);
    expect(Consent.safeParse({ ...consent, termsVersion: "" }).success).toBe(false);
    expect(Consent.safeParse({ ...consent, extra: 1 }).success).toBe(false);
  });

  it("aceita o verify com e sem consentimento", () => {
    const body = { email: "novo@exemplo.com", code: "000000", rememberDevice: false };
    expect(VerifyCodeBody.safeParse(body).success).toBe(true);
    expect(
      VerifyCodeBody.safeParse({
        ...body,
        consent: { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true },
      }).success,
    ).toBe(true);
  });
});
