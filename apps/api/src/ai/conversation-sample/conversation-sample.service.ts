import { Injectable } from "@nestjs/common";

import { aiMessageContext } from "../../common/crypto/encrypted-fields";
import { FieldCipher } from "../../common/crypto/field-cipher";
import { PrismaService } from "../../database/prisma.service";
import { SecurityAuditService } from "../../security-audit/security-audit.service";
import { maskConversationText } from "./mask-conversation";

/** Conversas por sorteio. Pouco de propósito: é para conferir a qualidade, não para ler todo mundo. */
export const SAMPLE_SIZE = 5;

export interface SampleMessageView {
  role: "user" | "assistant";
  /** Já com os marcadores no lugar dos dados. */
  text: string;
  /** Ferramentas de onde vieram os números da resposta. */
  sources: string[];
}

/** Sem id, pessoa nem data: nada que ligue a conversa a alguém. */
export interface SampleConversationView {
  messages: SampleMessageView[];
}

/**
 * Amostra de conversas com a IA no painel (M7-09, RF-ADM-05). Sorteia, grava na auditoria quem viu a conversa de
 * quem (RNF-SEG-10) e só depois lê o texto. Se a auditoria falhar, nada é lido.
 */
@Injectable()
export class ConversationSampleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly audit: SecurityAuditService,
  ) {}

  async draw(adminUserId: string): Promise<{ items: SampleConversationView[] }> {
    const drawn = await this.prisma.$queryRaw<{ id: string; userId: string }[]>`
      SELECT id, user_id AS "userId" FROM ai_conversations
      WHERE message_count > 0 ORDER BY random() LIMIT ${SAMPLE_SIZE}`;

    await this.prisma.$transaction(async (tx) => {
      for (const { id, userId } of drawn) {
        await this.audit.record(
          {
            kind: "admin_access",
            userId,
            actorUserId: adminUserId,
            details: { view: "conversationSample", conversationId: id },
          },
          tx,
        );
      }
    });

    const items = await Promise.all(drawn.map(({ id, userId }) => this.read(id, userId)));
    // A pessoa pode ter apagado a conversa entre o sorteio e a leitura.
    return { items: items.filter(({ messages }) => messages.length > 0) };
  }

  private async read(conversationId: string, userId: string): Promise<SampleConversationView> {
    const [rows, people] = await Promise.all([
      this.prisma.aiMessage.findMany({
        where: { conversationId, userId },
        orderBy: { position: "asc" },
        select: { role: true, contentCiphertext: true, sources: true },
      }),
      // A pessoa e quem divide um espaço com ela: são os nomes que mais aparecem na conversa.
      this.prisma.user.findMany({
        where: {
          OR: [
            { id: userId },
            { spaceMemberships: { some: { space: { members: { some: { userId } } } } } },
          ],
        },
        select: { name: true },
      }),
    ]);
    const names = people.flatMap(({ name }) => (name ? [name] : []));
    return {
      messages: rows.map((row) => ({
        role: row.role,
        text: maskConversationText(
          this.cipher.decrypt(row.contentCiphertext, aiMessageContext(userId)),
          names,
        ),
        sources: row.sources,
      })),
    };
  }
}
