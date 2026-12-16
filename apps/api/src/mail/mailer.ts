/** Quem manda e-mail. O serviço de verdade entra com a D-14; até lá, só os de desenvolvimento e teste. */
export abstract class Mailer {
  abstract sendLoginCode(to: string, code: string): Promise<void>;
  /** Aviso de entrada em aparelho novo (RNF-SEG-18). */
  abstract sendNewDeviceNotice(to: string, device: string): Promise<void>;
  /** Aviso sobre a conta, ex.: troca de e-mail marcada, cancelada ou feita (RNF-SEG-19). */
  abstract sendAccountNotice(to: string, message: string): Promise<void>;
  /** Código para trocar o e-mail. Diz para qual e-mail é a troca, para não ser confundido com o de entrada. */
  abstract sendEmailChangeCode(to: string, code: string, newEmail: string): Promise<void>;
}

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
}

/** Testes: guarda os e-mails na memória. */
export class MemoryMailer extends Mailer {
  readonly sent: { to: string; code: string }[] = [];
  readonly notices: { to: string; device: string }[] = [];
  readonly accountNotices: { to: string; message: string }[] = [];
  readonly changeCodes: { to: string; code: string; newEmail: string }[] = [];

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

  lastChangeCodeFor(to: string): string | undefined {
    return this.changeCodes.findLast((m) => m.to === to)?.code;
  }

  lastCodeFor(to: string): string | undefined {
    return this.sent.findLast((m) => m.to === to)?.code;
  }
}
