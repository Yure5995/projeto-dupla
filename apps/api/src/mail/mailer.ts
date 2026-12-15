/** Quem manda e-mail. O serviço de verdade entra com a D-14; até lá, só os de desenvolvimento e teste. */
export abstract class Mailer {
  abstract sendLoginCode(to: string, code: string): Promise<void>;
}

/**
 * Desenvolvimento: mostra o código no terminal, para entrar sem e-mail de verdade.
 * Vai direto para o terminal, nunca para os logs (RNF-SEG-04). Em produção a API nem sobe com ele.
 */
export class ConsoleMailer extends Mailer {
  async sendLoginCode(to: string, code: string): Promise<void> {
    process.stdout.write(`\n[e-mail de desenvolvimento] para ${to}: o seu código é ${code}\n\n`);
  }
}

/** Testes: guarda os e-mails na memória. */
export class MemoryMailer extends Mailer {
  readonly sent: { to: string; code: string }[] = [];

  async sendLoginCode(to: string, code: string): Promise<void> {
    this.sent.push({ to, code });
  }

  lastCodeFor(to: string): string | undefined {
    return this.sent.findLast((m) => m.to === to)?.code;
  }
}
