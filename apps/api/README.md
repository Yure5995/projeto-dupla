# API do Rumo (`@rumo/api`)

NestJS + Prisma + Postgres (Neon). Dona: pessoa **A** (D-09).

## Rodar no teu computador

1. Copie `.env.example` para `.env` e preencha. As chaves de criptografia são geradas com o comando que está no próprio arquivo.
2. Banco: crie o teu banco no Neon (D-06, um por pessoa) e uma branch `shadow` para o `migrate dev`.
3. Rode, nesta pasta:

```bash
pnpm db:deploy
```

4. Uma vez por banco, no SQL Editor do Neon, cole o conteúdo de `prisma/sql/app-role.sql`. Depois defina a senha do `rumo_app` e use esse usuário em `DATABASE_URL`.
5. `pnpm dev` e abra http://localhost:3333/docs

### Login e sessões

- Toda rota é **fechada por padrão**. Rota aberta leva `@Public()` (ex.: `/health`, `/v1/auth/code`).
- Na rota fechada, quem está logado vem com `@CurrentAuth()`: `{ userId, sessionId }`. Sempre filtre os dados por `userId`.
- Todo `POST`/`PUT`/`PATCH`/`DELETE` exige o cabeçalho `X-Requested-With: rumo` (contra CSRF). O aplicativo manda `X-Client: mobile`.
- Tokens: o de acesso vale 15 min e é assinado com `SESSION_TOKEN_KEY`. O de renovação é trocado a cada uso, e só o hash dele fica no banco.

### Entrar sem e-mail de verdade

Em desenvolvimento (`MAIL_TRANSPORT=console`), o código de login aparece **no terminal** do `pnpm dev`, numa linha `[e-mail de desenvolvimento]`.
Ele nunca vai para os logs. O serviço de e-mail de verdade entra quando a D-14 for decidida. Até lá a API **não sobe em produção**, de propósito.

## Mudar o banco

- O schema fica dividido por área em `prisma/schema/<area>.prisma` (RNF-DAD-12).
- **No máximo uma migração por PR.** Antes de subir, traga a `main`. Se ela tiver migração nova, apague a tua e gere de novo:

```bash
pnpm db:migrate --name o_que_mudou
```

- Migração só anda para frente: nunca edite uma que já está na `main`.
- O teste "as migrações batem com o schema" falha se alguém mudar o schema e esquecer a migração.

## Testes

`pnpm test` sobe um Postgres de verdade dentro do Node (PGlite), aplica as migrações e o `app-role.sql`, e roda tudo. Não precisa de Docker nem de internet, e funciona igual no Windows.

## Segurança do banco

- **E-mail (e depois telefone e textos livres):** cifrados na aplicação com AES-256-GCM (`src/common/crypto/field-cipher.ts`). A busca usa um índice cego (HMAC).
- **Troca de chave:**
  1. Acrescente `2:<nova>` em `DATA_ENCRYPTION_KEYS`.
  2. Mude `DATA_ENCRYPTION_CURRENT_KEY=2`.
  3. Os valores antigos continuam abrindo, e `needsRotation()` diz quais cifrar de novo.
- **Usuários do banco:** a API usa o `rumo_app`, que só lê e escreve dados. Só as migrações usam o dono do banco.
