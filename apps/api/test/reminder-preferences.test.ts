import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ReminderPreferencesService } from "../src/reminders/reminder-preferences.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Preferências de lembrete (M6-05, RF-LEM-03). "Outro usuário não acessa" fica no ownership.test.ts;
// o lembrete de conta lendo daqui fica no bill-reminders.test.ts.

const URL = "/v1/me/reminders";
const DEFAULT = { enabled: true, channel: "email", hour: 8, version: 1 };
let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe("preferências de lembrete", () => {
  it("sem login, ver e editar dão 401", async () => {
    expect((await t.http().get(URL)).status).toBe(401);
    const write = await t
      .http()
      .patch(`${URL}/bill`)
      .set("X-Requested-With", "rumo")
      .send({ version: 1, enabled: false });
    expect(write.status).toBe(401);
  });

  it("quem nunca salvou vê os dois lembretes ligados, por e-mail, a partir das 8h, e só o canal e-mail", async () => {
    const ana = await t.signIn("lembrete-padrao");
    const response = await ana.get(URL);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        { kind: "bill", ...DEFAULT },
        { kind: "goal_contribution", ...DEFAULT },
      ],
      channels: ["email"],
    });
  });

  it("salva só o lembrete e o campo enviados", async () => {
    const ana = await t.signIn("lembrete-salva");
    const off = await ana.patch(`${URL}/bill`).send({ version: 1, enabled: false });
    expect(off.status).toBe(200);
    expect(off.body).toEqual({
      kind: "bill",
      enabled: false,
      channel: "email",
      hour: 8,
      version: 2,
    });

    const later = await ana.patch(`${URL}/bill`).send({ version: 2, hour: 19 });
    expect(later.body).toEqual({
      kind: "bill",
      enabled: false,
      channel: "email",
      hour: 19,
      version: 3,
    });

    const items = (await ana.get(URL)).body.items;
    expect(items).toEqual([later.body, { kind: "goal_contribution", ...DEFAULT }]);
  });

  it("versão antiga dá 409 e não muda nada, também na primeira vez em dois aparelhos", async () => {
    const ana = await t.signIn("lembrete-versao");
    expect(
      (await ana.patch(`${URL}/goal_contribution`).send({ version: 1, hour: 21 })).status,
    ).toBe(200);
    // O outro aparelho abriu a tela antes, com a versão 1 do padrão.
    const stale = await ana.patch(`${URL}/goal_contribution`).send({ version: 1, enabled: false });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    // Versão que nunca existiu também.
    expect((await ana.patch(`${URL}/bill`).send({ version: 5, hour: 9 })).status).toBe(409);
    const items = (await ana.get(URL)).body.items;
    expect(items[0]).toEqual({ kind: "bill", ...DEFAULT });
    expect(items[1]).toMatchObject({ enabled: true, hour: 21, version: 2 });
  });

  it("recusa hora fora de 0 a 23, canal que ainda não existe, lembrete desconhecido e pedido sem mudança", async () => {
    const ana = await t.signIn("lembrete-recusa");
    const bad: [string, Record<string, unknown>][] = [
      ["bill", { version: 1, hour: 24 }],
      ["bill", { version: 1, hour: -1 }],
      ["bill", { version: 1, hour: 8.5 }],
      ["bill", { version: 1, channel: "whatsapp" }],
      ["bill", { version: 1, enabled: "não" }],
      ["bill", { version: 1 }],
      ["bill", { enabled: false }],
      ["bill", { version: 1, enabled: false, userId: ana.id }],
      ["lesson", { version: 1, enabled: false }],
    ];
    for (const [kind, body] of bad) {
      const response = await ana.patch(`${URL}/${kind}`).send(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.body.code).toBe("validation_failed");
    }
    const ok = await ana.patch(`${URL}/bill`).send({ version: 1, hour: 0 });
    expect(ok.body.hour).toBe(0);
  });

  it("os lembretes leem o padrão para quem nunca salvou e a escolha de quem salvou", async () => {
    const ana = await t.signIn("lembrete-leitura");
    const bia = await t.signIn("lembrete-leitura");
    await bia.patch(`${URL}/goal_contribution`).send({ version: 1, enabled: false, hour: 18 });
    const settings = await t.app
      .get(ReminderPreferencesService)
      .settingsFor("goal_contribution", [ana.id, bia.id]);
    expect(settings.get(ana.id)).toEqual({ enabled: true, channel: "email", hour: 8 });
    expect(settings.get(bia.id)).toEqual({ enabled: false, channel: "email", hour: 18 });
  });
});
