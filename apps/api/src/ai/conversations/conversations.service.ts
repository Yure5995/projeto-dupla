import { Inject, Injectable, Logger } from "@nestjs/common";

import { aiMessageContext } from "../../common/crypto/encrypted-fields";
import { FieldCipher } from "../../common/crypto/field-cipher";
import { PrismaService } from "../../database/prisma.service";
import { AiClient } from "../ai-client.service";
import type { AiMessage, AiReply } from "../ai.types";
import type { EntryProposal } from "../entry-proposals/entry-proposals.schemas";
import { PROPOSE_ENTRY, proposalFrom } from "../entry-proposals/propose-entry.tool";
import { AiToolbox } from "../tools/ai-toolbox";
import { ASSISTANT_INSTRUCTIONS } from "./assistant-instructions";
import { ConversationErrors } from "./conversations.errors";
import type {
  ConversationSummary,
  ConversationView,
  MessageView,
  SendMessageResult,
} from "./conversations.schemas";
import { CONVERSATION_TEXTS as T } from "./conversations.texts";
import { findInvestmentIssue } from "./investment-guard";
import { MessageLimitService } from "./message-limit.service";

/** Mensagens numa conversa (da pessoa e do assistente). Passou, a pessoa começa outra. */
export const MAX_MESSAGES_PER_CONVERSATION = 100;
/** Conversas guardadas por pessoa. */
export const MAX_CONVERSATIONS = 50;
/** Quantas mensagens anteriores vão para a IA junto com a nova. As mais antigas ficam só no banco. */
export const HISTORY_SENT = 20;
/** Quantas vezes a IA pode pedir ferramentas antes de responder, numa mensagem. Limita o custo. */
export const MAX_TOOL_ROUNDS = 4;
/** Token do tempo máximo de um envio, em milissegundos: a vez de envio da conversa vence depois dele. */
export const AI_SEND_LOCK_MS = Symbol("AI_SEND_LOCK_MS");
/** Tamanho máximo da resposta da IA. */
export const MAX_OUTPUT_TOKENS = 1_024;

interface StoredRow {
  id: string;
  role: "user" | "assistant";
  contentCiphertext: Uint8Array;
  sources: string[];
  createdAt: Date;
}

/**
 * Conversa com o assistente (M5-04, RF-IA-01). A conversa é da pessoa da sessão, nunca do espaço, e
 * qualquer conversa de outra pessoa responde como se não existisse. Cada mensagem passa pelo limite do
 * dia, depois pela IA com as instruções fixas e as ferramentas de leitura (M5-03), e só é guardada quando a
 * IA responde: falha deixa a conversa como estava e devolve a mensagem ao limite do dia. Um envio por vez
 * em cada conversa: o segundo ao mesmo tempo recebe 409 antes de chamar a IA.
 */
@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly ai: AiClient,
    private readonly toolbox: AiToolbox,
    private readonly limit: MessageLimitService,
    @Inject(AI_SEND_LOCK_MS) private readonly sendLockMs: number,
  ) {}

  async list(userId: string): Promise<{ items: ConversationSummary[] }> {
    const rows = await this.prisma.aiConversation.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: MAX_CONVERSATIONS,
    });
    return { items: rows.map(summary) };
  }

  async create(userId: string): Promise<ConversationSummary> {
    const count = await this.prisma.aiConversation.count({ where: { userId } });
    if (count >= MAX_CONVERSATIONS) throw ConversationErrors.tooManyConversations();
    return summary(await this.prisma.aiConversation.create({ data: { userId } }));
  }

  async get(userId: string, id: string): Promise<ConversationView> {
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id, userId },
      include: { messages: { orderBy: { position: "asc" } } },
    });
    if (!conversation) throw ConversationErrors.notFound();
    return {
      ...summary(conversation),
      messages: conversation.messages.map((row) => this.view(userId, row)),
    };
  }

  /** Apaga a conversa e as mensagens dela. O limite do dia não volta. */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.aiConversation.deleteMany({ where: { id, userId } });
    if (count === 0) throw ConversationErrors.notFound();
  }

  async send(userId: string, id: string, text: string): Promise<SendMessageResult> {
    const conversation = await this.prisma.aiConversation.findFirst({ where: { id, userId } });
    if (!conversation) throw ConversationErrors.notFound();
    const before = conversation.messageCount;
    if (before + 2 > MAX_MESSAGES_PER_CONVERSATION) throw ConversationErrors.conversationFull();

    // Um envio por vez na conversa, antes de chamar a IA: o segundo leria o mesmo histórico e ficaria
    // gravado como se tivesse visto a resposta do primeiro.
    const lock = await this.claimSending(userId, id);
    try {
      const slot = await this.limit.reserve(userId);
      if (!slot) throw ConversationErrors.dailyLimit(this.limit.secondsUntilTomorrow());

      const receivedAt = new Date();
      let rows: readonly [StoredRow, StoredRow];
      let proposals: EntryProposal[];
      try {
        const answer = await this.answer(userId, id, text);
        proposals = answer.proposals;
        rows = await this.save(userId, id, before, lock, receivedAt, text, answer);
      } catch (error) {
        // A IA não respondeu (fora do ar, teto do dia, demora) ou a conversa mudou: nada foi guardado,
        // então a mensagem não conta no dia.
        await this.limit
          .release(userId, slot)
          .catch(() => this.logger.warn("Não foi possível devolver a mensagem ao limite do dia."));
        throw error;
      }

      return {
        userMessage: this.view(userId, rows[0]),
        assistantMessage: this.view(userId, rows[1]),
        proposals,
        messagesLeftToday: Math.max(0, this.limit.perDay - slot.used),
      };
    } finally {
      // Solta a vez, se ainda for a deste envio. Depois de guardar, ela já foi solta no mesmo comando.
      await this.prisma.aiConversation
        .updateMany({ where: { id, userId, sendingUntil: lock }, data: { sendingUntil: null } })
        .catch(() => this.logger.warn("Não foi possível soltar a vez de envio da conversa."));
    }
  }

  /**
   * Marca a conversa como "respondendo" até `lock`, num comando só: dois envios ao mesmo tempo, mesmo em
   * duas instâncias, não pegam a vez juntos. A vez vence sozinha (a API caiu no meio), depois do tempo
   * máximo de todas as voltas com a IA.
   */
  private async claimSending(userId: string, id: string): Promise<Date> {
    const now = new Date();
    const lock = new Date(now.getTime() + this.sendLockMs);
    const { count } = await this.prisma.aiConversation.updateMany({
      where: { id, userId, OR: [{ sendingUntil: null }, { sendingUntil: { lt: now } }] },
      data: { sendingUntil: lock },
    });
    if (count === 0) {
      const exists = await this.prisma.aiConversation.count({ where: { id, userId } });
      throw exists ? ConversationErrors.messageInProgress() : ConversationErrors.notFound();
    }
    return lock;
  }

  /**
   * Guarda a pergunta e a resposta só se a conversa ainda está como estava antes de chamar a IA: mesma
   * quantidade de mensagens e a vez ainda deste envio. Senão, 409 e nada é guardado.
   */
  private async save(
    userId: string,
    id: string,
    before: number,
    lock: Date,
    receivedAt: Date,
    text: string,
    answer: { text: string; sources: string[] },
  ): Promise<readonly [StoredRow, StoredRow]> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.aiConversation.updateMany({
        where: { id, userId, messageCount: before, sendingUntil: lock },
        data: { messageCount: { increment: 2 }, sendingUntil: null },
      });
      if (count === 0) {
        const stillThere = await tx.aiConversation.count({ where: { id, userId } });
        throw stillThere ? ConversationErrors.messageInProgress() : ConversationErrors.notFound();
      }
      const userMessage = await tx.aiMessage.create({
        data: {
          conversationId: id,
          userId,
          position: before + 1,
          role: "user",
          contentCiphertext: this.seal(userId, text),
          createdAt: receivedAt,
        },
      });
      const assistantMessage = await tx.aiMessage.create({
        data: {
          conversationId: id,
          userId,
          position: before + 2,
          role: "assistant",
          contentCiphertext: this.seal(userId, answer.text),
          sources: answer.sources,
        },
      });
      return [userMessage, assistantMessage] as const;
    });
  }

  /**
   * Manda a conversa à IA e roda as ferramentas que ela pedir, até ela responder em texto. O `AiClient`
   * tira os dados pessoais de tudo antes de cada envio. As ferramentas recebem sempre a pessoa da sessão.
   */
  private async answer(
    userId: string,
    conversationId: string,
    text: string,
  ): Promise<{ text: string; sources: string[]; proposals: EntryProposal[] }> {
    const messages: AiMessage[] = [
      ...(await this.history(userId, conversationId)),
      { role: "user", text },
    ];
    const tools = this.toolbox.definitions();
    const sources = new Set<string>();
    const proposals: EntryProposal[] = [];
    let reply: AiReply | undefined;

    for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
      reply = await this.ai.complete(userId, {
        instructions: ASSISTANT_INSTRUCTIONS,
        messages,
        tools,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      });
      if (reply.toolCalls.length === 0) break;
      if (round === MAX_TOOL_ROUNDS) {
        // Ainda pedindo ferramentas na última volta: não roda mais nada e fica com o texto, se houver.
        this.logger.warn({ rounds: round }, "IA pediu ferramentas demais numa mensagem.");
        break;
      }
      const results = await this.toolbox.run(userId, reply.toolCalls);
      messages.push({ role: "assistant", text: reply.text, toolCalls: reply.toolCalls });
      messages.push(...results);
      for (const [index, call] of reply.toolCalls.entries()) {
        const result = results[index];
        if (result?.role !== "tool" || isToolError(result.result)) continue;
        sources.add(call.name);
        const proposal = call.name === PROPOSE_ENTRY ? proposalFrom(result.result) : null;
        if (proposal) proposals.push(proposal);
      }
    }

    const answer = reply?.text.trim();
    const issue = answer ? findInvestmentIssue(answer) : null;
    if (issue) {
      // A resposta da IA não é guardada nem mostrada, e por isso também não volta no histórico.
      // O gasto proposto junto também sai: a recusa vai sozinha.
      this.logger.warn({ issue }, "Resposta da IA trocada pela recusa de investimento.");
      return { text: T.investmentRefusal, sources: [], proposals: [] };
    }
    const fallback = proposals.length > 0 ? T.proposalReady : T.noAnswer;
    return { text: answer ? answer : fallback, sources: [...sources], proposals };
  }

  /** As últimas mensagens da conversa, na ordem, só o texto. O resultado das ferramentas não é guardado. */
  private async history(userId: string, conversationId: string): Promise<AiMessage[]> {
    const rows = await this.prisma.aiMessage.findMany({
      where: { conversationId, userId },
      orderBy: { position: "desc" },
      take: HISTORY_SENT,
    });
    return rows.reverse().map((row) => {
      const content = this.open(userId, row.contentCiphertext);
      return row.role === "user"
        ? { role: "user", text: content }
        : { role: "assistant", text: content };
    });
  }

  private seal(userId: string, text: string) {
    return this.cipher.encrypt(text, aiMessageContext(userId));
  }

  private open(userId: string, payload: Uint8Array): string {
    return this.cipher.decrypt(payload, aiMessageContext(userId));
  }

  private view(userId: string, row: StoredRow): MessageView {
    return {
      id: row.id,
      role: row.role,
      text: this.open(userId, row.contentCiphertext),
      sources: row.sources,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

function summary(row: {
  id: string;
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
}): ConversationSummary {
  return {
    id: row.id,
    messageCount: row.messageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const isToolError = (value: unknown) =>
  value !== null && typeof value === "object" && "error" in value;
