import { randomBytes } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Mailer } from "../mail/mailer";
import { AccessTokens } from "./access-tokens";
import { AuthErrors } from "./auth.errors";
import type { IssuedTokens } from "./cookies";

const DAY_MS = 86_400_000;
/** "Lembrar este aparelho": até 30 dias sem usar (RNF-SEG-20). */
export const REMEMBER_TTL_MS = 30 * DAY_MS;
/** Sem "lembrar": o cookie some ao fechar o navegador, e o servidor corta em 12 h de qualquer jeito. */
export const SHORT_TTL_MS = 12 * 3_600_000;
/** Duas abas renovando juntas usam o mesmo token. Dentro deste tempo isso não é roubo. */
export const REUSE_GRACE_MS = 10_000;
/** `lastUsedAt` é gravado no máximo uma vez a cada 5 minutos, para não escrever no banco a cada chamada. */
const TOUCH_EVERY_MS = 5 * 60_000;

const REFRESH_CONTEXT = "refresh_tokens.token";

export type RevokeReason = "logout" | "logout_all" | "signed_out_elsewhere" | "reuse_detected";

export interface AuthContext {
  userId: string;
  sessionId: string;
}

export interface SessionView {
  id: string;
  device: string;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

/** Sessões, renovação com troca a cada uso e saída (RF-CON-02, RNF-SEG-18, RNF-SEG-20). */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly tokens: AccessTokens,
    private readonly mailer: Mailer,
    private readonly events: UsageEventsService,
  ) {}

  /** Abre uma sessão depois do código certo. Conta que já existia e aparelho novo: avisa por e-mail. */
  async start(input: {
    userId: string;
    email: string;
    isNewUser: boolean;
    rememberDevice: boolean;
    device: string;
  }): Promise<IssuedTokens> {
    // Conta antes de criar a sessão nova, para saber se o aparelho é novo. A limpeza apaga as sessões
    // encerradas há 30 dias (M7-10): conta antiga sem nenhuma sessão também avisa.
    const isNewDevice =
      !input.isNewUser &&
      (await this.prisma.session.count({
        where: { userId: input.userId, device: input.device },
      })) === 0;

    // O código já foi gasto: a sessão é criada antes de qualquer coisa que possa falhar.
    const now = Date.now();
    const expiresAt = new Date(now + (input.rememberDevice ? REMEMBER_TTL_MS : SHORT_TTL_MS));
    const refresh = this.newRefreshToken();
    const session = await this.prisma.session.create({
      data: {
        userId: input.userId,
        device: input.device,
        rememberDevice: input.rememberDevice,
        expiresAt,
        refreshTokens: { create: { tokenHash: refresh.hash, expiresAt } },
      },
    });

    // Aviso e evento são melhor esforço: se falharem, a pessoa entra do mesmo jeito.
    if (isNewDevice) {
      await this.mailer
        .sendNewDeviceNotice(input.email, input.device)
        .catch((error: unknown) =>
          this.logger.error(
            { err: error, sessionId: session.id },
            "Aviso de aparelho novo falhou.",
          ),
        );
    }
    await this.events
      .track(input.isNewUser ? "signup_completed" : "login_completed", {
        remember_device: input.rememberDevice,
      })
      .catch((error: unknown) => this.logger.error({ err: error }, "Evento de entrada falhou."));
    return this.issue(session.id, input.userId, refresh.token, expiresAt, input.rememberDevice);
  }

  /**
   * Troca o token de renovação por um novo. Token já usado de novo, fora da folga de 10 s, é sinal de roubo:
   * a sessão inteira cai (`session_revoked`).
   * Dentro da folga (duas abas ao mesmo tempo) devolve `null`: a outra aba já recebeu os cookies novos.
   */
  async refresh(token: string | undefined): Promise<IssuedTokens | null> {
    if (!token) throw AuthErrors.sessionExpired();
    const found = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hashRefresh(token) },
      include: { session: true },
    });
    if (!found) throw AuthErrors.sessionExpired();

    const { session } = found;
    const now = new Date();
    if (session.revokedAt) throw AuthErrors.sessionRevoked();

    if (found.usedAt) {
      if (now.getTime() - found.usedAt.getTime() <= REUSE_GRACE_MS) return null;
      await this.revoke(session.id, "reuse_detected");
      this.logger.warn(
        { sessionId: session.id },
        "Token de renovação reutilizado: sessão derrubada.",
      );
      throw AuthErrors.sessionRevoked();
    }
    if (found.expiresAt <= now || session.expiresAt <= now) throw AuthErrors.sessionExpired();

    const expiresAt = new Date(
      now.getTime() + (session.rememberDevice ? REMEMBER_TTL_MS : SHORT_TTL_MS),
    );
    const next = this.newRefreshToken();
    const rotated = await this.prisma.$transaction(async (tx) => {
      const used = await tx.refreshToken.updateMany({
        where: { id: found.id, usedAt: null },
        data: { usedAt: now },
      });
      if (used.count === 0) return false;
      await tx.refreshToken.create({
        data: { sessionId: session.id, tokenHash: next.hash, expiresAt },
      });
      await tx.session.update({ where: { id: session.id }, data: { expiresAt, lastUsedAt: now } });
      return true;
    });
    // Outra chamada gastou o token no mesmo instante: é a mesma situação das duas abas.
    if (!rotated) return null;
    return this.issue(session.id, session.userId, next.token, expiresAt, session.rememberDevice);
  }

  /** Confere o token de acesso e a sessão no banco. Usado pelo guarda de login em toda rota fechada. */
  async authenticate(accessToken: string | undefined): Promise<AuthContext> {
    if (!accessToken) throw AuthErrors.unauthenticated();
    const result = this.tokens.verify(accessToken);
    if (!result.ok)
      throw result.reason === "expired"
        ? AuthErrors.sessionExpired()
        : AuthErrors.unauthenticated();

    const { sid, uid } = result.claims;
    const session = await this.prisma.session.findUnique({ where: { id: sid } });
    if (!session || session.userId !== uid) throw AuthErrors.unauthenticated();
    if (session.revokedAt) throw AuthErrors.sessionRevoked();
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) throw AuthErrors.sessionExpired();

    if (now - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
      await this.prisma.session.update({ where: { id: sid }, data: { lastUsedAt: new Date(now) } });
    }
    return { userId: uid, sessionId: sid };
  }

  /** Acha a sessão de quem está saindo, pelo token de renovação ou pelo de acesso. Nunca dá erro. */
  async findSessionId(refreshToken?: string, accessToken?: string): Promise<string | undefined> {
    if (refreshToken) {
      const found = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: this.hashRefresh(refreshToken) },
        select: { sessionId: true },
      });
      if (found) return found.sessionId;
    }
    if (accessToken) {
      const result = this.tokens.verify(accessToken);
      // Token vencido ainda serve para saber qual sessão encerrar.
      if (result.ok) return result.claims.sid;
    }
    return undefined;
  }

  async list(auth: AuthContext): Promise<SessionView[]> {
    const sessions = await this.prisma.session.findMany({
      where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
    });
    return sessions.map((s) => ({
      id: s.id,
      device: s.device,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.id === auth.sessionId,
    }));
  }

  /** Encerra uma sessão da própria pessoa. Sessão de outra pessoa responde igual a inexistente (404). */
  async revokeOwn(auth: AuthContext, sessionId: string): Promise<void> {
    const result = await this.prisma.session.updateMany({
      where: { id: sessionId, userId: auth.userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "signed_out_elsewhere" },
    });
    if (result.count === 0) throw AuthErrors.sessionNotFound();
  }

  /** "Sair de todos os aparelhos", este também (RNF-SEG-18). */
  async revokeAll(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "logout_all" },
    });
  }

  async revoke(sessionId: string, reason: RevokeReason): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  private issue(
    sessionId: string,
    userId: string,
    refreshToken: string,
    refreshExpiresAt: Date,
    rememberDevice: boolean,
  ): IssuedTokens {
    const access = this.tokens.sign(sessionId, userId);
    return {
      accessToken: access.token,
      accessExpiresAt: access.expiresAt,
      refreshToken,
      refreshExpiresAt,
      rememberDevice,
    };
  }

  private newRefreshToken() {
    const token = randomBytes(32).toString("base64url");
    return { token, hash: this.hashRefresh(token) };
  }

  private hashRefresh(token: string) {
    return this.cipher.blindIndex(token, REFRESH_CONTEXT);
  }
}
