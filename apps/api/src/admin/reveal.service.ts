import { Injectable } from "@nestjs/common";

import { SecurityAuditService } from "../security-audit/security-audit.service";
import type { AdminContext } from "./admin-route";
import { Revealed } from "./masking";

/**
 * O "mostrar" do painel (M7-04, RNF-SEG-10, RNF-SEG-40): o único jeito de um dado pessoal sair sem máscara.
 * Grava quem viu o quê antes de ler o dado. Se não gravar, dá erro e nada é lido.
 */
@Injectable()
export class RevealService {
  constructor(private readonly audit: SecurityAuditService) {}

  async reveal<T extends object>(
    admin: AdminContext,
    /** De quem é o dado, e os nomes dos campos (nunca os valores). */
    target: { userId: string; fields: string[] },
    read: () => Promise<T>,
  ): Promise<Revealed<T>> {
    await this.audit.record({
      kind: "admin_access",
      userId: target.userId,
      actorUserId: admin.userId,
      details: { action: "reveal", fields: target.fields },
    });
    return new Revealed(await read());
  }
}
