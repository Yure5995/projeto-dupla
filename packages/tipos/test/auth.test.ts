import { describe, expect, it } from "vitest";
import {
  Consent,
  Cpf,
  Email,
  isValidCpf,
  maskCpf,
  OneTimeCode,
  SignupBody,
  VerifyCodeBody,
} from "../src/index.js";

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

  it("confere os dígitos do CPF e guarda só os números", () => {
    for (const typed of ["529.982.247-25", "52998224725", " 529 982 247 25 "]) {
      expect(Cpf.parse(typed)).toBe("52998224725");
    }
    expect(isValidCpf("12345678909")).toBe(true);
    for (const wrong of ["529.982.247-24", "529.982.247-2", "111.111.111-11", "", "a52998224725"]) {
      expect(Cpf.safeParse(wrong).success).toBe(false);
    }
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
  });

  it("só termina o cadastro com aceite e CPF; o passe no corpo é só do aplicativo (M7-28)", () => {
    const body = {
      email: "novo@exemplo.com",
      rememberDevice: false,
      consent: { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true },
      cpf: "529.982.247-25",
    };
    expect(SignupBody.parse(body).cpf).toBe("52998224725");
    expect(SignupBody.safeParse({ ...body, signupPass: "abc" }).success).toBe(true);
    expect(SignupBody.safeParse({ ...body, cpf: undefined }).success).toBe(false);
    expect(SignupBody.safeParse({ ...body, consent: undefined }).success).toBe(false);
    expect(SignupBody.safeParse({ ...body, code: "000000" }).success).toBe(false);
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
