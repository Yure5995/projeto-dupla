# Contrato do login (M0-07 e M0-08)

Combinado entre a API (Yure, pessoa A) e a web (Oman, pessoa B), para a tela de login (M0-09) começar **com mock**
antes da API ficar pronta. Mudou algo aqui? É por PR, com os dois de acordo, e avisando em "O que pode afetar o outro".

- Nomes em inglês (D-15). Textos para a pessoa em português, vindos da API em `message`.
- Base: `/v1`. Todo corpo é JSON.
- Quando o `packages/tipos` existir (M0-03), os schemas da seção 6 vão para lá
  (`packages/tipos/src/auth.ts`), e a API e a web passam a usar o mesmo arquivo (RNF-API-07).
- **Domínios (D-13):** a web (Vercel) chama a API (Render) pelo servidor do Next, em todos os ambientes:
  `/api/* → API_ORIGIN/*`, com `API_ORIGIN=http://127.0.0.1:3333` no computador de cada um e a URL HTTPS do Render em homologação
  e produção. O navegador nunca fala com a API direto. Os cookies ficam no endereço da web, **sem `Domain`**.
  🟡 Ainda falta registrar aqui os endereços definitivos e, se a web adotar o Better Auth, como fica a sessão.

## 1. Fluxo

```
[e-mail] --POST /v1/auth/code--> [tela do código] --POST /v1/auth/verify--> logado
                                          |
                                          +-- 400 consent_required --> [CPF + termos + 18 anos, em até 24 h] --POST /v1/auth/signup--> logado
```

1. A pessoa digita o e-mail e a web chama `POST /v1/auth/code`. A resposta é **igual** exista a conta ou não (RNF-SEG-17).
2. A pessoa digita o código e a web chama `POST /v1/auth/verify`.
   - Se a conta já existe, entra.
   - Se a conta é nova e o corpo veio sem `consent`, a resposta é `400 consent_required`. **O código é gasto** e, no lugar
     dele, a API deixa um **passe de cadastro**, que vale até 24 horas (M7-28, RNF-ACE-05): a pessoa lê os termos com calma,
     e a web termina com `POST /v1/auth/signup`.
   - Com `consent` e sem `cpf`, a resposta é `400 cpf_required`, com o passe também (M2-24).
   - Com `code`, `consent` e `cpf` juntos, o `verify` cria a conta direto, sem passe.
3. Daí em diante, a web só usa cookies. Quando a API responder `401 session_expired`, a web chama `POST /v1/auth/refresh` uma vez
   e repete a chamada. Se o refresh também der 401, a web volta para a tela de e-mail.

## 2. Rotas

| Rota | Corpo | Sucesso | Erros próprios |
|---|---|---|---|
| `POST /v1/auth/code` | `{ email }` | `202 { expiresInSeconds: 600, resendInSeconds: 60 }` | `429 too_many_requests`, `502 email_not_sent` |
| `POST /v1/auth/verify` | `{ email, code, rememberDevice, consent?, cpf? }` | `200 { user, isNewUser }` + cookies | `400 invalid_code`, `400 code_expired`, `400 too_many_attempts`, `400 consent_required`, `400 cpf_required`, `400 signup_refused` |
| `POST /v1/auth/signup` | `{ email, rememberDevice, consent, cpf }` + cookie `rumo_signup` | `200 { user, isNewUser: true }` + cookies | `400 signup_expired`, `400 signup_refused`, `400 too_many_attempts`, `400 validation_failed` |
| `POST /v1/auth/refresh` | nenhum (web) | `204` + cookies novos | `401 session_expired`, `401 session_revoked` |
| `POST /v1/auth/logout` | nenhum | `204`, cookies apagados | nenhum (sempre 204) |
| `GET /v1/auth/sessions` | — | `200 { items: Session[] }` | `401` |
| `DELETE /v1/auth/sessions/:id` | — | `204` | `404 not_found` |
| `DELETE /v1/auth/sessions` | — | `204`, sai de **todos** os aparelhos, este também | `401` |
| `GET /v1/me` | — | `200 User` | `401 unauthenticated` |
| `POST /v1/me/email-change` | `{ newEmail }` | `202 { expiresInSeconds: 600 }`, igual exista conta com o e-mail novo ou não | `400 same_email`, `409 email_change_pending`, `429 too_many_requests` |
| `POST /v1/me/email-change/confirm` | `{ oldCode, newCode }` | `200 { effectiveAt }`: a troca fica marcada para 24 h depois | `400 invalid_code`, `400 code_expired`, `400 too_many_attempts`, `404 not_found` |
| `GET /v1/me/email-change` | — | `200 { item: { newEmail, status: "awaiting_codes" \| "scheduled", effectiveAt } \| null }` | `401` |
| `DELETE /v1/me/email-change` | — | `204`, cancela a troca | `404 not_found` |

Regras:
- **Código (RNF-SEG-16):** tem 6 dígitos e vale 10 minutos. Na 5ª tentativa errada ele é queimado (`too_many_attempts`), e a pessoa pede outro.
- **Passe do cadastro (M7-28):** vale 24 horas, uma vez só, e só para o e-mail que recebeu o código. Há um por e-mail: um código novo
  aposenta o anterior. Não é sessão e não entra em conta que já existe. Vencido, já usado, de outro e-mail ou com conta já criada, a
  resposta é a mesma, `400 signup_expired`, e a pessoa pede outro código.
- **CPF (M2-24):** só para criar a conta; numa conta que já existe, o campo é ignorado. Aceita com ou sem pontuação, e dígito errado
  dá `400 validation_failed` no campo `cpf`. Uma conta por CPF: se ele já tem conta, a resposta é `400 signup_refused`, com uma
  mensagem que **não diz o motivo**. O passe (ou o código) continua valendo para corrigir o número, mas cada recusa conta como tentativa, e
  na 5ª ele é queimado. O CPF nunca volta no `verify` nem no `GET /v1/me`; o `GET /v1/me/profile` mostra só `maskedCpf` (`***.982.247-**`).
- **CPF de conta antiga (M2-24, proposta):** com `maskedCpf: null`, a web pede o CPF no próximo acesso, no lugar da tela aberta, e manda
  `POST /v1/me/profile/cpf` com `{ cpf }`. A resposta é o perfil. Erros: `400 validation_failed` (dígito errado), `400 cpf_refused` (não diz
  o motivo), `409 cpf_already_set` e, depois de 5 recusas em 24 h, `429 too_many_requests` com `Retry-After`. Sem o CPF, continuam abertas
  as telas de entrar, Mais, direitos e documentos. **A API não bloqueia as outras rotas:** quem pede é a tela.
- **Reenvio:** depois de `resendInSeconds`. Antes disso, `429` com cabeçalho `Retry-After`, e a tela mostra a contagem.
- **E-mail que não saiu (`502 email_not_sent`):** a resposta é a mesma exista a conta ou não. A pessoa pode tentar de novo na hora, sem
  a espera de 60 s, e o código que não saiu não serve para entrar. A tentativa continua contando nos limites por e-mail, por IP e por dia
  (RNF-SEG-17). Vale também para os códigos da troca de e-mail.
- **`rememberDevice`:**
  - `true`: a sessão dura até 30 dias de uso;
  - `false`: termina quando o navegador fecha.
- **Refresh trocado a cada uso (RNF-SEG-20):** se alguém usar um refresh antigo, a sessão inteira cai, com `401 session_revoked`.
- **Recuperar o acesso = trocar o e-mail (RF-CON-03, RNF-SEG-19, M0-10).** Só logada, e só com o e-mail antigo:
  - a pessoa digita o e-mail novo e recebe um código em cada e-mail. Os dois juntos confirmam a troca;
  - cada e-mail recebe um código próprio da troca, que diz para qual e-mail ela é e não serve para entrar;
  - se o e-mail novo já é de outra conta, a resposta é a mesma (`202`), mas ele recebe só um aviso, sem código. Assim, ninguém descobre por aqui quem tem conta (RNF-SEG-17);
  - a troca só vale **24 h depois**. Os dois e-mails recebem aviso, e qualquer aparelho logado pode cancelar nesse tempo;
  - quando a troca acontece, os outros aparelhos saem da conta; o que confirmou a troca continua dentro;
  - a tela "Minha conta" usa o `GET` para mostrar "Troca marcada para <data>" com o botão "Cancelar";
  - quem perdeu o e-mail antigo não troca sozinho: fala com o suporte, até existir o segundo fator.

## 3. Formato dos erros

É o mesmo de toda a API (M0-04): `{ code, message, fields? }`.

```json
{ "code": "invalid_code", "message": "Código errado. Confira e tente de novo." }
{ "code": "validation_failed", "message": "Alguns dados não estão certos.", "fields": [{ "field": "email", "message": "E-mail inválido" }] }
```

A web mostra o `message` direto. Para decidir o que fazer, olha só o `code`.

| `code` | O que a web faz |
|---|---|
| `invalid_code` | Mostra o erro no campo do código, que continua habilitado. |
| `code_expired`, `too_many_attempts` | Volta para "pedir novo código". |
| `consent_required`, `cpf_required` | Abre a tela de CPF, termos e 18 anos, depois chama o `signup`. |
| `signup_refused` | Mostra a mensagem na mesma tela; o passe continua valendo. |
| `signup_expired` | Volta para "pedir novo código". |
| `session_expired` | Chama o refresh uma vez e repete a chamada. |
| `session_revoked`, `unauthenticated` | Vai para a tela de e-mail. |
| `too_many_requests` | Mostra a mensagem e respeita o `Retry-After`, em segundos. |
| `email_not_sent` | Mostra a mensagem e deixa pedir de novo na hora. |
| `same_email`, `email_change_pending` | Mostra a mensagem no campo do e-mail novo. |

## 4. Cookies e segurança (web)

| Cookie | Conteúdo | Atributos |
|---|---|---|
| `rumo_access` | Token de acesso (15 min) | `HttpOnly; Secure; SameSite=Lax; Path=/`; mesmo `Max-Age` do `rumo_refresh` |
| `rumo_refresh` | Token de renovação | `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth`; `Max-Age` de 30 dias se `rememberDevice`, senão cookie de sessão |
| `rumo_signup` | Passe do cadastro (só em conta nova) | `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth`; `Max-Age` de 24 horas; apagado ao criar a conta |

- **Nada de token no `localStorage` (RNF-SEG-21).** A web nunca lê os tokens, porque eles nem chegam ao JavaScript.
- Todo `fetch` usa `credentials: "include"`.
- **Contra CSRF:** todo `POST`/`DELETE` leva o cabeçalho `X-Requested-With: rumo`. Sem ele, a API responde `403 forbidden`.
- Em desenvolvimento (`http://localhost`), a API manda os cookies sem `Secure`.
- Como a web sempre repassa por `/api/*` (D-13), a API usa `AUTH_COOKIE_PATH_PREFIX=/api` em todos os ambientes: o `rumo_refresh` vai com `Path=/api/v1/auth`.
- Duas abas renovando juntas: a segunda recebe `204` **sem** cookies novos (a primeira já trocou os cookies do navegador). Basta repetir a chamada.

## 5. Aplicativo e WhatsApp (depois do MVP web, mas já previsto — RNF-API-06)

- **Quem manda `X-Client: mobile`** recebe os tokens no corpo do `verify` e do `refresh`, em vez de cookies:
  `{ user, isNewUser, accessToken, refreshToken, accessExpiresAt }`.
- **Conta nova:** o `consent_required` traz o passe no corpo, `{ code, message, signupPass }`, e o app manda `signupPass` no corpo do `signup`.
- **Depois disso:**
  - as chamadas vão com `Authorization: Bearer <accessToken>`;
  - o refresh vai com corpo `{ refreshToken }`.
- **Refresh repetido em até 10 s** (duas chamadas com o mesmo `refreshToken`): a segunda recebe `204` sem corpo.
  O app guarda um refresh por vez; se receber `204`, espera a primeira chamada terminar e usa os tokens que ela trouxe.

A web **não** usa isso.

## 6. Schemas (copiar para `packages/tipos/src/auth.ts` no M0-03)

```ts
import { z } from "zod";

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const OneTimeCode = z.string().regex(/^\d{6}$/, "O código tem 6 números");

export const RequestCodeBody = z.strictObject({ email: Email });
export const RequestCodeResponse = z.object({
  expiresInSeconds: z.number().int(),
  resendInSeconds: z.number().int(),
});

export const Consent = z.strictObject({
  termsVersion: z.string().min(1), // ex.: "2026-12-15"
  privacyVersion: z.string().min(1),
  isAdult: z.literal(true), // declaração de 18 anos (RF-CON-05)
});

export const VerifyCodeBody = z.strictObject({
  email: Email,
  code: OneTimeCode,
  rememberDevice: z.boolean(),
  consent: Consent.optional(),
  cpf: Cpf.optional(), // packages/tipos/src/cpf.ts; obrigatório só para criar a conta
});

export const SignupBody = z.strictObject({
  email: Email,
  rememberDevice: z.boolean(),
  consent: Consent,
  cpf: Cpf,
  signupPass: z.string().min(1).max(256).optional(), // só o aplicativo; na web vai no cookie
});

export const User = z.object({
  id: z.uuid(),
  email: Email,
  createdAt: z.iso.datetime(), // ISO 8601 em UTC
});

export const VerifyCodeResponse = z.object({ user: User, isNewUser: z.boolean() });

export const Session = z.object({
  id: z.uuid(),
  device: z.string(), // ex.: "Chrome no Windows"
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  current: z.boolean(), // é este aparelho
});

export const AuthErrorCode = z.enum([
  "invalid_code",
  "code_expired",
  "too_many_attempts",
  "consent_required",
  "cpf_required",
  "signup_refused",
  "signup_expired",
  "session_expired",
  "session_revoked",
  "unauthenticated",
  "too_many_requests",
  "email_not_sent",
  "same_email",
  "email_change_pending",
  "not_found",
  "validation_failed",
]);
```

## 7. Mock para a web (até a API ficar pronta)

| Situação | Como provocar no mock |
|---|---|
| Conta existente | Qualquer e-mail. O código `000000` entra. |
| Conta nova | E-mail que começa com `novo`. O `verify` dá `consent_required`, e o `signup` termina o cadastro em até 24 horas. |
| CPF recusado | O CPF fictício `123.456.789-09` dá `signup_refused` (no cadastro) ou a recusa do pedido às contas antigas. |
| Conta antiga, sem CPF | E-mail que começa com `antigo`. Depois de entrar, as telas pedem o CPF. |
| Código errado | Qualquer código diferente de `000000` dá `invalid_code`. Na 5ª vez, dá `too_many_attempts`. |
| Código vencido | Código `999999` dá `code_expired`. |
| Limite | E-mail que começa com `limite` faz o `/code` dar `429` com `Retry-After: 30`. |

Os mesmos casos viram os testes da API no M0-07. Assim o mock e a API se comportam igual.
