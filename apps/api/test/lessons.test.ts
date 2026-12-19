import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { freshIp, startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Lição concluída (M6-04, RF-EDU-03). "Outro usuário não acessa" fica em `ownership.test.ts`.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await t.close();
});

const completed = async (user: Pick<TestUser, "get">) =>
  (
    (await user.get("/v1/lessons")).body.items as { lesson: string; completedAt: string | null }[]
  ).filter((item) => item.completedAt !== null);

describe("lições", () => {
  it("lista as 5 na ordem, nenhuma concluída para quem acabou de chegar", async () => {
    const user = await t.signIn("licoes");
    const res = await user.get("/v1/lessons");
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual(
      ["interest", "consortium", "bid", "financing", "down_payment"].map((lesson) => ({
        lesson,
        completedAt: null,
      })),
    );
  });

  it("marca e desmarca; repetir não muda a data nem conta outro evento", async () => {
    const user = await t.signIn("marca");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    // Os eventos de pessoa ativa (M7-05) ficam de fora.
    const lessonCalls = () => track.mock.calls.filter(([name]) => !name.startsWith("active_"));

    const first = await user.put("/v1/lessons/bid/completion");
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ lesson: "bid", completedAt: expect.any(String) });
    const again = await user.put("/v1/lessons/bid/completion");
    expect(again.body).toEqual(first.body);
    expect(await completed(user)).toEqual([first.body]);
    expect(lessonCalls()).toEqual([["lesson_completed", { lesson: "bid" }]]);

    expect((await user.del("/v1/lessons/bid/completion")).status).toBe(204);
    expect((await user.del("/v1/lessons/bid/completion")).status).toBe(204);
    expect(await completed(user)).toEqual([]);
    expect(lessonCalls()).toHaveLength(1);
  });

  it("a conclusão vale em outro aparelho", async () => {
    const phone = await t.signIn("aparelhos");
    await phone.put("/v1/lessons/interest/completion");

    // O limite de "um código por minuto" vale por e-mail: envelhece o código do primeiro aparelho.
    await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    const post = (url: string) =>
      t.http().post(url).set("X-Requested-With", "rumo").set("X-Forwarded-For", freshIp());
    const code = await post("/v1/auth/code").send({ email: phone.email });
    expect(code.status).toBe(202);
    const verify = await post("/v1/auth/verify").send({
      email: phone.email,
      code: t.mailer.lastCodeFor(phone.email),
      rememberDevice: false,
    });
    expect(verify.status).toBe(200);
    const cookie = (verify.headers["set-cookie"] as unknown as string[])
      .map((line) => line.split(";")[0])
      .join("; ");
    expect(cookie).not.toBe(phone.cookie);

    const computer = { get: (url: string) => t.http().get(url).set("Cookie", cookie) };
    expect((await completed(computer)).map((item) => item.lesson)).toEqual(["interest"]);
  });

  it("recusa lição que não existe", async () => {
    const user = await t.signIn("inexistente");
    expect((await user.put("/v1/lessons/golpes/completion")).status).toBe(400);
    expect((await user.del("/v1/lessons/golpes/completion")).status).toBe(400);
  });

  it("falha na métrica não desfaz a conclusão", async () => {
    const user = await t.signIn("metrica");
    vi.spyOn(t.app.get(UsageEventsService), "track").mockRejectedValue(new Error("banco fora"));
    expect((await user.put("/v1/lessons/financing/completion")).status).toBe(200);
    expect(await completed(user)).toHaveLength(1);
  });
});
