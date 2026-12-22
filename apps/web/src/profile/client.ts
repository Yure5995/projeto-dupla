// Cliente do perfil (M2-20, `GET/PATCH /v1/me/profile`). Em produção é sempre a API; fora dela, sem
// NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { call, type Result } from "../entries/client";
import { profileCopy } from "./copy";

export interface ProfileView {
  name: string | null;
  city: string | null;
  /** `***.982.247-**`; `null` em conta criada antes do CPF no cadastro. */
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
  get(): Promise<Result<ProfileView>>;
  update(changes: ProfileChanges): Promise<Result<ProfileView>>;
}

export const httpProfileClient: ProfileClient = {
  mock: false,
  get: () => call<ProfileView>("GET", "/me/profile"),
  update: (changes) => call<ProfileView>("PATCH", "/me/profile", changes),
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
