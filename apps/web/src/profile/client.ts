// Cliente do perfil (M2-20, `GET/PATCH /v1/me/profile`). Em produção é sempre a API; fora dela, sem
// NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { mockOldAccountKey, mockRefusedCpf } from "../auth/client";
import { call, type Result } from "../entries/client";
import { maskCpf } from "@rumo/tipos";
import { profileCopy } from "./copy";

export interface ProfileView {
  name: string | null;
  city: string | null;
  /** `***.982.247-**`; `null` em conta antiga que ainda não informou. */
  maskedCpf: string | null;
  version: number;
}

/** Só o que mudou, mais a versão. `null` apaga o campo. */
export interface ProfileChanges {
  version: number;
  name?: string | null;
  city?: string | null;
}

export interface ProfileClient {
  readonly mock: boolean;
  /** `quiet`: sem sessão, não troca a tela aberta pelo aviso de entrar. */
  get(options?: { quiet?: boolean }): Promise<Result<ProfileView>>;
  update(changes: ProfileChanges): Promise<Result<ProfileView>>;
  /** CPF de conta antiga (M2-24), só os números. */
  setCpf(cpf: string): Promise<Result<ProfileView>>;
}

export const httpProfileClient: ProfileClient = {
  mock: false,
  get: (options) => call<ProfileView>("GET", "/me/profile", undefined, options),
  update: (changes) => call<ProfileView>("PATCH", "/me/profile", changes),
  setCpf: (cpf) => call<ProfileView>("POST", "/me/profile/cpf", { cpf }),
};

/** Mock em memória. Some ao recarregar a página. */
export function createMockProfileClient(): ProfileClient {
  let profile: ProfileView = {
    name: "Ana Souza",
    city: "Recife",
    maskedCpf: "***.982.247-**",
    version: 1,
  };
  return {
    mock: true,
    async get() {
      const old = sessionStorage.getItem(mockOldAccountKey) !== null;
      return { ok: true, value: old ? { ...profile, maskedCpf: null } : profile };
    },
    async setCpf(cpf) {
      if (cpf === mockRefusedCpf) return { ok: false, message: profileCopy.cpfRefused };
      sessionStorage.removeItem(mockOldAccountKey);
      profile = { ...profile, maskedCpf: maskCpf(cpf) };
      return { ok: true, value: profile };
    },
    async update({ version, ...changes }) {
      if (version !== profile.version) {
        return { ok: false, message: profileCopy.conflict };
      }
      profile = { ...profile, ...changes, version: version + 1 };
      return { ok: true, value: profile };
    },
  };
}

export function profileClient(): ProfileClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpProfileClient : createMockProfileClient();
}
