import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { type FieldCipher, normalizeEmail } from "../common/crypto/field-cipher";
import type { PrismaClient } from "../generated/prisma/client";
import { ADMIN_TEXTS } from "./admin.texts";
import { hashSetupCode, newSetupCode, SETUP_CODE_TTL_HOURS } from "./setup-code";

const T = ADMIN_TEXTS.script;

// Quem é admin só muda por aqui, pelo `src/scripts/admins.ts`. Nenhuma rota chama estas funções, e o usuário
// de banco da API não tem permissão para o que elas gravam (prisma/sql/app-role.sql).

/** Dá o papel e devolve o código de cadastro. A pessoa ainda precisa entrar e cadastrar o segundo fator. */
export async function grantAdmin(prisma: PrismaClient, cipher: FieldCipher, email: string) {
  const { userId, admin } = await findAccount(prisma, cipher, email);
  if (admin && !admin.revokedAt) throw new Error(T.alreadyAdmin);
  return resetSetup(prisma, cipher, userId);
}

/**
 * Celular perdido: apaga o segundo fator, encerra as sessões do painel e devolve outro código de cadastro.
 * Não é um atalho: até cadastrar um app autenticador novo, a conta não abre nada no painel.
 */
export async function resetSecondFactor(prisma: PrismaClient, cipher: FieldCipher, email: string) {
  const { userId, admin } = await findAccount(prisma, cipher, email);
  if (!admin || admin.revokedAt) throw new Error(T.notAdmin);
  return resetSetup(prisma, cipher, userId);
}

/** Tira o papel. Vale na chamada seguinte, mesmo com a sessão aberta. */
export async function revokeAdmin(prisma: PrismaClient, cipher: FieldCipher, email: string) {
  const { admin } = await findAccount(prisma, cipher, email);
  if (!admin || admin.revokedAt) throw new Error(T.notAdmin);
  const now = new Date();
  await prisma.$transaction([
    prisma.admin.update({
      where: { id: admin.id },
      data: { ...CLEAN, setupCodeHash: null, setupExpiresAt: null, revokedAt: now },
    }),
    closeSessions(prisma, admin.id, now),
  ]);
}

const CLEAN = {
  totpSecretCiphertext: null,
  totpConfirmedAt: null,
  totpLastStep: null,
  failedAttempts: 0,
  lockedUntil: null,
};

async function findAccount(prisma: PrismaClient, cipher: FieldCipher, email: string) {
  const user = await prisma.user.findFirst({
    where: { emailHash: cipher.blindIndex(normalizeEmail(email), EMAIL_CONTEXT), deletedAt: null },
    include: { admin: true },
  });
  if (!user) throw new Error(T.noAccount);
  return { userId: user.id, admin: user.admin };
}

async function resetSetup(prisma: PrismaClient, cipher: FieldCipher, userId: string) {
  const now = new Date();
  const setupCode = newSetupCode();
  const setup = {
    setupCodeHash: hashSetupCode(cipher, userId, setupCode),
    setupExpiresAt: new Date(now.getTime() + SETUP_CODE_TTL_HOURS * 3_600_000),
  };
  await prisma.$transaction(async (tx) => {
    const { id } = await tx.admin.upsert({
      where: { userId },
      create: { userId, ...setup },
      update: { ...CLEAN, ...setup, revokedAt: null },
    });
    await closeSessions(tx, id, now);
  });
  return setupCode;
}

const closeSessions = (db: Pick<PrismaClient, "adminSession">, adminId: string, now: Date) =>
  db.adminSession.updateMany({ where: { adminId, revokedAt: null }, data: { revokedAt: now } });
