import type { MoneyCents } from "@rumo/tipos";

import { MAIL_TEXTS as T } from "./mail.texts";

/** O que vai ao parceiro. Nulo é o que a pessoa não autorizou. Nunca leva o CPF. */
export interface PartnerLeadData {
  name: string;
  contact: string;
  goalValue: MoneyCents;
  /** Renda média por mês. */
  income: MoneyCents | null;
  /** Só os totais. `remainingPrincipal` nulo: a pessoa não sabe o saldo de alguma. */
  debts: {
    count: number;
    monthlyPayment: MoneyCents;
    remainingPrincipal: MoneyCents | null;
  } | null;
}

export interface PartnerLeadMail extends PartnerLeadData {
  /** Código do pedido, para o parceiro e a dupla falarem do mesmo. */
  reference: string;
  partnerName: string;
}

/** Quem manda e-mail. Em produção, o Resend (D-14); em desenvolvimento e testes, o terminal e a memória. */
export abstract class Mailer {
  abstract sendLoginCode(to: string, code: string): Promise<void>;
  /** Aviso de entrada em aparelho novo (RNF-SEG-18). */
  abstract sendNewDeviceNotice(to: string, device: string): Promise<void>;
  /** Aviso sobre a conta, ex.: troca de e-mail marcada, cancelada ou feita (RNF-SEG-19). */
  abstract sendAccountNotice(to: string, message: string): Promise<void>;
  /** Código para trocar o e-mail. Diz para qual e-mail é a troca, para não ser confundido com o de entrada. */
  abstract sendEmailChangeCode(to: string, code: string, newEmail: string): Promise<void>;
  /** Lembrete de conta a vencer (M3-14). Só quantas contas: sem valor nem descrição. */
  abstract sendBillReminder(to: string, count: number): Promise<void>;
  /** Código para confirmar a identidade antes de exportar os dados ou apagar a conta (M7-11). */
  abstract sendIdentityCode(to: string, code: string, purpose: IdentityPurpose): Promise<void>;
  /** Pedido de contato para o parceiro (M4-12). Mesma `deliveryKey` em 24 h, um e-mail só. */
  abstract sendPartnerLead(to: string, lead: PartnerLeadMail, deliveryKey: string): Promise<void>;
  /** Fechamento do mês pronto (M3-30). Só o nome do mês: os valores ficam no app. */
  abstract sendMonthClosing(to: string, monthName: string): Promise<void>;
  /** Lembrete de aporte da meta (M6-06). Sem valor: só o convite para abrir o app. */
  abstract sendGoalReminder(to: string): Promise<void>;
}

/** Para que serve o código de confirmação de identidade. */
export type IdentityPurpose = "data_export" | "account_deletion";

/**
 * Desenvolvimento: mostra o código no terminal, para entrar sem e-mail de verdade.
 * Vai direto para o terminal, nunca para os logs (RNF-SEG-04). Em produção a API nem sobe com ele.
 */
export class ConsoleMailer extends Mailer {
  async sendLoginCode(to: string, code: string): Promise<void> {
    process.stdout.write(`\n[e-mail de desenvolvimento] para ${to}: o seu código é ${code}\n\n`);
  }

  async sendNewDeviceNotice(to: string, device: string): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: entraram na sua conta em ${device}\n\n`,
    );
  }

  async sendAccountNotice(to: string, message: string): Promise<void> {
    process.stdout.write(`\n[e-mail de desenvolvimento] para ${to}: ${message}\n\n`);
  }

  async sendEmailChangeCode(to: string, code: string, newEmail: string): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: código ${code} para trocar o e-mail da conta para ${newEmail}\n\n`,
    );
  }

  async sendBillReminder(to: string, count: number): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: ${T.billReminder.text(count)}\n\n`,
    );
  }

  async sendIdentityCode(to: string, code: string, purpose: IdentityPurpose): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: ${T.identityCode[purpose].text(code)}\n\n`,
    );
  }

  async sendPartnerLead(to: string, lead: PartnerLeadMail): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: ${T.partnerLead.text(lead)}\n\n`,
    );
  }

  async sendMonthClosing(to: string, monthName: string): Promise<void> {
    process.stdout.write(
      `\n[e-mail de desenvolvimento] para ${to}: ${T.monthClosing.text(monthName)}\n\n`,
    );
  }

  async sendGoalReminder(to: string): Promise<void> {
    process.stdout.write(`\n[e-mail de desenvolvimento] para ${to}: ${T.goalReminder.text()}\n\n`);
  }
}

/** Testes: guarda os e-mails na memória. */
export class MemoryMailer extends Mailer {
  readonly sent: { to: string; code: string }[] = [];
  readonly notices: { to: string; device: string }[] = [];
  readonly accountNotices: { to: string; message: string }[] = [];
  readonly changeCodes: { to: string; code: string; newEmail: string }[] = [];
  readonly billReminders: { to: string; count: number }[] = [];
  readonly identityCodes: { to: string; code: string; purpose: IdentityPurpose }[] = [];
  readonly partnerLeads: { to: string; lead: PartnerLeadMail; deliveryKey: string }[] = [];
  readonly monthClosings: { to: string; monthName: string }[] = [];
  readonly goalReminders: { to: string }[] = [];

  async sendLoginCode(to: string, code: string): Promise<void> {
    this.sent.push({ to, code });
  }

  async sendNewDeviceNotice(to: string, device: string): Promise<void> {
    this.notices.push({ to, device });
  }

  async sendAccountNotice(to: string, message: string): Promise<void> {
    this.accountNotices.push({ to, message });
  }

  async sendEmailChangeCode(to: string, code: string, newEmail: string): Promise<void> {
    this.changeCodes.push({ to, code, newEmail });
  }

  async sendBillReminder(to: string, count: number): Promise<void> {
    this.billReminders.push({ to, count });
  }

  async sendIdentityCode(to: string, code: string, purpose: IdentityPurpose): Promise<void> {
    this.identityCodes.push({ to, code, purpose });
  }

  lastIdentityCodeFor(to: string, purpose: IdentityPurpose): string | undefined {
    return this.identityCodes.findLast((m) => m.to === to && m.purpose === purpose)?.code;
  }

  async sendPartnerLead(to: string, lead: PartnerLeadMail, deliveryKey: string): Promise<void> {
    this.partnerLeads.push({ to, lead, deliveryKey });
  }

  async sendMonthClosing(to: string, monthName: string): Promise<void> {
    this.monthClosings.push({ to, monthName });
  }

  async sendGoalReminder(to: string): Promise<void> {
    this.goalReminders.push({ to });
  }

  lastChangeCodeFor(to: string): string | undefined {
    return this.changeCodes.findLast((m) => m.to === to)?.code;
  }

  lastCodeFor(to: string): string | undefined {
    return this.sent.findLast((m) => m.to === to)?.code;
  }
}

/** Falha no envio. A mensagem leva só o status e o tipo do erro do serviço: nunca a chave, o código ou o e-mail. */
export class MailDeliveryError extends Error {
  constructor(
    readonly status: number | null,
    readonly reason: string,
  ) {
    super(`O envio de e-mail falhou (${status ?? "sem resposta"}: ${reason}).`);
    this.name = "MailDeliveryError";
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Produção (D-14): envia pela API HTTP do Resend (`POST https://api.resend.com/emails`), sem pacote novo.
 * Só texto puro, sem link. Uma falha vira `MailDeliveryError`, que quem chama trata como hoje.
 */
export class ResendMailer extends Mailer {
  static readonly endpoint = "https://api.resend.com/emails";

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
  ) {
    super();
  }

  async sendLoginCode(to: string, code: string): Promise<void> {
    await this.send(to, T.loginCode.subject, T.loginCode.text(code));
  }

  async sendNewDeviceNotice(to: string, device: string): Promise<void> {
    await this.send(to, T.newDevice.subject, T.newDevice.text(device));
  }

  async sendAccountNotice(to: string, message: string): Promise<void> {
    await this.send(to, T.accountNotice.subject, T.accountNotice.text(message));
  }

  async sendEmailChangeCode(to: string, code: string, newEmail: string): Promise<void> {
    await this.send(to, T.emailChangeCode.subject, T.emailChangeCode.text(code, newEmail));
  }

  async sendBillReminder(to: string, count: number): Promise<void> {
    await this.send(to, T.billReminder.subject, T.billReminder.text(count));
  }

  async sendIdentityCode(to: string, code: string, purpose: IdentityPurpose): Promise<void> {
    const texts = T.identityCode[purpose];
    await this.send(to, texts.subject, texts.text(code));
  }

  async sendPartnerLead(to: string, lead: PartnerLeadMail, deliveryKey: string): Promise<void> {
    await this.send(to, T.partnerLead.subject, T.partnerLead.text(lead), deliveryKey);
  }

  async sendMonthClosing(to: string, monthName: string): Promise<void> {
    await this.send(to, T.monthClosing.subject(monthName), T.monthClosing.text(monthName));
  }

  async sendGoalReminder(to: string): Promise<void> {
    await this.send(to, T.goalReminder.subject, T.goalReminder.text());
  }

  /** Com `idempotencyKey`, repetir em 24 h não entrega de novo (o Resend devolve a primeira resposta). */
  private async send(
    to: string,
    subject: string,
    text: string,
    idempotencyKey?: string,
  ): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchImpl(ResendMailer.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: JSON.stringify({ from: this.from, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw new MailDeliveryError(null, error instanceof Error ? error.name : "network_error");
    }
    if (response.ok) return;
    // O Resend responde com `name` (ex.: "validation_error"). A `message` dele pode citar o e-mail: fica de fora.
    const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
    const reason = typeof body?.name === "string" ? body.name : "unknown_error";
    throw new MailDeliveryError(response.status, reason);
  }
}
