/** Quem manda e-mail. O serviço de verdade entra com a D-14; até lá, só os de desenvolvimento e teste. */
export abstract class Mailer {
  abstract sendLoginCode(to: string, code: string): Promise<void>;
  /** Aviso de entrada em aparelho novo (RNF-SEG-18). */
  abstract sendNewDeviceNotice(to: string, device: string): Promise<void>;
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
}

/** Testes: guarda os e-mails na memória. */
export class MemoryMailer extends Mailer {
  readonly sent: { to: string; code: string }[] = [];
  readonly notices: { to: string; device: string }[] = [];

  async sendLoginCode(to: string, code: string): Promise<void> {
    this.sent.push({ to, code });
  }

  async sendNewDeviceNotice(to: string, device: string): Promise<void> {
    this.notices.push({ to, device });
  }

  lastCodeFor(to: string): string | undefined {
    return this.sent.findLast((m) => m.to === to)?.code;
  }
}
