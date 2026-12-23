import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { Public } from "../common/public.decorator";
import { CurrentAuth } from "./auth.guard";
import {
  RefreshDto,
  RequestCodeDto,
  SessionIdDto,
  SignupDto,
  type UserView,
  VerifyCodeDto,
} from "./auth.schemas";
import { AuthService, SignupPendingError } from "./auth.service";
import {
  ACCESS_COOKIE,
  AuthCookies,
  bearerToken,
  type IssuedTokens,
  isMobileClient,
  readCookie,
  REFRESH_COOKIE,
  SIGNUP_COOKIE,
} from "./cookies";
import { describeDevice } from "./device";
import { type AuthContext, SessionsService } from "./sessions.service";

// Rotas do docs/CONTRATO-LOGIN.md. Limites por IP mais rígidos que o geral (RNF-SEG-42).
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly cookies: AuthCookies,
  ) {}

  @Public()
  @Post("code")
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestCode(@Body() body: RequestCodeDto, @Req() req: Request) {
    return this.auth.requestCode(body.email, req.ip ?? "unknown");
  }

  @Public()
  @Post("verify")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verify(
    @Body() body: VerifyCodeDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.auth.verifyCode(body, { issueSignupPass: true });
      return await this.enter(req, res, result, body.rememberDevice);
    } catch (error) {
      if (!(error instanceof SignupPendingError)) throw error;
      // Web: o passe vai num cookie que o JavaScript não lê. Aplicativo: no corpo do erro.
      if (isMobileClient(req)) throw error.withPassInBody();
      this.cookies.setSignupPass(res, error.pass, error.expiresAt);
      throw error;
    }
  }

  /** Termina o cadastro com o passe de 24 horas (M7-28): o código já foi gasto no `verify`. */
  @Public()
  @Post("signup")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async signup(
    @Body() body: SignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const mobile = isMobileClient(req);
    const user = await this.auth.finishSignup(
      body,
      mobile ? body.signupPass : readCookie(req, SIGNUP_COOKIE),
    );
    if (!mobile) this.cookies.clearSignupPass(res);
    return this.enter(req, res, { user, isNewUser: true }, body.rememberDevice);
  }

  @Public()
  @Post("refresh")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(
    @Body() body: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const mobile = isMobileClient(req);
    try {
      const tokens = await this.sessions.refresh(
        mobile ? body.refreshToken : readCookie(req, REFRESH_COOKIE),
      );
      if (!tokens) {
        // Duas abas renovaram juntas: a outra já recebeu os cookies novos.
        res.status(204);
        return;
      }
      const delivered = this.deliver(req, res, tokens);
      res.status(mobile ? 200 : 204);
      return mobile ? delivered : undefined;
    } catch (error) {
      if (!mobile) this.cookies.clear(res);
      throw error;
    }
  }

  /** Sempre 204, mesmo sem sessão: sair nunca falha. */
  @Public()
  @Post("logout")
  @HttpCode(204)
  async logout(
    @Body() body: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = isMobileClient(req) ? body.refreshToken : readCookie(req, REFRESH_COOKIE);
    const sessionId = await this.sessions.findSessionId(
      refreshToken,
      bearerToken(req) ?? readCookie(req, ACCESS_COOKIE),
    );
    if (sessionId) await this.sessions.revoke(sessionId, "logout");
    this.cookies.clear(res);
  }

  @Get("sessions")
  async listSessions(@CurrentAuth() auth: AuthContext) {
    return { items: await this.sessions.list(auth) };
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param() params: SessionIdDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.sessions.revokeOwn(auth, params.id);
    if (params.id === auth.sessionId) this.cookies.clear(res);
  }

  @Delete("sessions")
  @HttpCode(204)
  async revokeAllSessions(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.sessions.revokeAll(auth.userId);
    this.cookies.clear(res);
  }

  private async enter(
    req: Request,
    res: Response,
    { user, isNewUser }: { user: UserView; isNewUser: boolean },
    rememberDevice: boolean,
  ) {
    const tokens = await this.sessions.start({
      userId: user.id,
      email: user.email,
      isNewUser,
      rememberDevice,
      device: describeDevice(req.get("user-agent")),
    });
    return { user, isNewUser, ...this.deliver(req, res, tokens) };
  }

  /** Web: cookies. Aplicativo (`X-Client: mobile`): tokens no corpo (contrato, seção 5). */
  private deliver(req: Request, res: Response, tokens: IssuedTokens) {
    if (isMobileClient(req)) {
      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessExpiresAt: tokens.accessExpiresAt.toISOString(),
      };
    }
    this.cookies.set(res, tokens);
    return {};
  }
}
