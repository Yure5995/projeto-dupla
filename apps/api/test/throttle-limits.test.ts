import "reflect-metadata";

import { describe, expect, it } from "vitest";

import { ConversationSampleController } from "../src/ai/conversation-sample/conversation-sample.controller";
import { ConversationsController } from "../src/ai/conversations/conversations.controller";
import { AuthController } from "../src/auth/auth.controller";
import { EmailChangeController } from "../src/auth/email-change.controller";
import { DEFAULT_LIMIT, ROUTE_LIMITS } from "../src/common/throttle-limits";
import { EntriesController } from "../src/entries/entries.controller";
import { ImportsController } from "../src/imports/imports.controller";
import { PrivacyController } from "../src/privacy/privacy.controller";
import { ProfileController } from "../src/profile/profile.controller";

// Rotas caras ou sensíveis com limite mais apertado que o padrão (RNF-SEG-42, M7-14). Rota cara nova
// entra nesta lista no mesmo PR.

type Kind = keyof typeof ROUTE_LIMITS;

const ROUTES: [string, (...args: never[]) => unknown, Kind][] = [
  ["POST /v1/auth/code", AuthController.prototype.requestCode, "sendCode"],
  ["POST /v1/auth/verify", AuthController.prototype.verify, "verifyCode"],
  ["POST /v1/auth/signup", AuthController.prototype.signup, "verifyCode"],
  ["POST /v1/auth/refresh", AuthController.prototype.refresh, "refresh"],
  ["POST /v1/me/email-change", EmailChangeController.prototype.request, "sendCode"],
  ["POST /v1/me/email-change/confirm", EmailChangeController.prototype.confirm, "verifyCode"],
  ["POST /v1/imports", ImportsController.prototype.upload, "upload"],
  ["GET /v1/entries/export", EntriesController.prototype.export, "export"],
  ["GET /v1/admin/conversation-sample", ConversationSampleController.prototype.draw, "export"],
  ["POST /v1/me/identity-code", PrivacyController.prototype.requestCode, "sendCode"],
  ["POST /v1/me/export", PrivacyController.prototype.exportData, "export"],
  ["POST /v1/me/deletion", PrivacyController.prototype.confirmDeletion, "verifyCode"],
  ["POST /v1/me/profile/cpf", ProfileController.prototype.setCpf, "verifyCode"],
  ["POST /v1/assistant/conversations/:id/messages", ConversationsController.prototype.send, "ai"],
];

describe("limites das rotas caras", () => {
  it.each(ROUTES)("%s fica no limite dela ou abaixo", (_route, handler, kind) => {
    const limit = Reflect.getMetadata("THROTTLER:LIMITdefault", handler) as number | undefined;
    const ttl = Reflect.getMetadata("THROTTLER:TTLdefault", handler) as number | undefined;
    expect(limit, "sem @Throttle: fica no padrão de 120 por minuto").toBeDefined();
    expect(limit!).toBeLessThanOrEqual(ROUTE_LIMITS[kind].limit);
    expect(ttl!).toBeGreaterThanOrEqual(ROUTE_LIMITS[kind].ttl);
  });

  it("todo limite de rota cara é mais apertado que o padrão", () => {
    for (const limit of Object.values(ROUTE_LIMITS)) {
      expect(limit.limit).toBeLessThan(DEFAULT_LIMIT.limit);
    }
  });
});
