import { describe, expect, it, vi } from "vitest";

import { CODE_TTL_SECONDS } from "../src/auth/auth.service";
import { EMAIL_CHANGE_CODE_TTL_SECONDS } from "../src/auth/email-change.service";
import { CODE_VALID_MINUTES } from "../src/mail/mail.texts";
import { MailDeliveryError, ResendMailer } from "../src/mail/mailer";

// Envio pelo Resend (D-14), com o fetch simulado: nenhum teste chama o serviço de verdade.

const KEY = "re_chave_secreta_de_teste";
const FROM = "Rumo <codigo@rumo.test>";

function respond(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe("e-mail pelo Resend", () => {
  it("manda o código em HTML e texto puro, com a chave no cabeçalho", async () => {
    const fetchMock = respond(200, { id: "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794" });
    await new ResendMailer(KEY, FROM, fetchMock).sendLoginCode("ana@exemplo.com", "123456");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
    });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      from: FROM,
      to: ["ana@exemplo.com"],
      subject: "Seu código para entrar no Rumo",
      text: expect.stringContaining("123456"),
      html: expect.stringContaining("123456"),
    });
    expect(body.text).toContain(`${CODE_VALID_MINUTES} minutos`);
    expect(body.text).not.toMatch(/https?:\/\//);
    expect(body.html).toContain(`${CODE_VALID_MINUTES} minutos`);
    expect(body.html).not.toMatch(/<a\b/i);
  });

  it("o código de troca de e-mail diz para qual e-mail é a troca", async () => {
    const fetchMock = respond(200, { id: "x" });
    await new ResendMailer(KEY, FROM, fetchMock).sendEmailChangeCode(
      "ana@exemplo.com",
      "654321",
      "ana.nova@exemplo.com",
    );
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body.text).toContain("654321");
    expect(body.text).toContain("ana.nova@exemplo.com");
    expect(body).not.toHaveProperty("html");
  });

  it("erro do Resend vira MailDeliveryError sem a chave, o código nem o e-mail", async () => {
    const fetchMock = respond(403, {
      statusCode: 403,
      name: "validation_error",
      message: "You can only send testing emails to your own email address (ana@exemplo.com).",
    });
    const error = await new ResendMailer(KEY, FROM, fetchMock)
      .sendLoginCode("ana@exemplo.com", "123456")
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MailDeliveryError);
    expect(error).toMatchObject({ status: 403, reason: "validation_error" });
    const text = `${(error as Error).message} ${JSON.stringify(error)}`;
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("123456");
    expect(text).not.toContain("ana@exemplo.com");
  });

  it("falha de rede e resposta sem corpo também viram MailDeliveryError", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      new ResendMailer(KEY, FROM, offline).sendLoginCode("ana@exemplo.com", "123456"),
    ).rejects.toMatchObject({ name: "MailDeliveryError", status: null });

    const broken = vi.fn(async () => new Response("bad gateway", { status: 502 }));
    await expect(
      new ResendMailer(KEY, FROM, broken).sendLoginCode("ana@exemplo.com", "123456"),
    ).rejects.toMatchObject({ status: 502, reason: "unknown_error" });
  });

  it("o texto do e-mail bate com a validade real dos códigos", () => {
    expect(CODE_VALID_MINUTES * 60).toBe(CODE_TTL_SECONDS);
    expect(CODE_VALID_MINUTES * 60).toBe(EMAIL_CHANGE_CODE_TTL_SECONDS);
  });
});
