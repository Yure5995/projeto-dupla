# API do Rumo (`@rumo/api`)

NestJS + Prisma + Postgres (Neon). Dona: pessoa **A** (D-09).

## Rodar no teu computador

Siga o [guia de ambiente local](../../docs/AMBIENTE-LOCAL.md) para criar o banco individual, gerar as chaves e validar o login.

### Login e sessões

- Toda rota é **fechada por padrão**. Rota aberta leva `@Public()` (ex.: `/health`, `/v1/auth/code`).
- Na rota fechada, quem está logado vem com `@CurrentAuth()`: `{ userId, sessionId }`. Sempre filtre os dados por `userId`.
- Todo `POST`/`PUT`/`PATCH`/`DELETE` exige o cabeçalho `X-Requested-With: rumo` (contra CSRF). O aplicativo manda `X-Client: mobile`.
- Tokens: o de acesso vale 15 min e é assinado com `SESSION_TOKEN_KEY`. O de renovação é trocado a cada uso, e só o hash dele fica no banco.

### Entrar sem e-mail de verdade

Em desenvolvimento (`MAIL_TRANSPORT=console`), o código de login aparece **no terminal** do `pnpm dev`, numa linha `[e-mail de desenvolvimento]`.
Para testar a entrega, siga a etapa do Resend no guia de ambiente.

## Mudar o banco

- O schema fica dividido por área em `prisma/schema/<area>.prisma` (RNF-DAD-12).
- **No máximo uma migração por PR.** Antes de subir, traga a `main`. Se ela tiver migração nova, apague a tua e gere de novo:

```bash
pnpm db:migrate --name o_que_mudou
```

- Migração só anda para frente: nunca edite uma que já está na `main`.
- O teste "as migrações batem com o schema" falha se alguém mudar o schema e esquecer a migração.

## Parceiros (sem tela)

Os parceiros, as taxas e a comissão (M4-11) entram por um arquivo JSON, gravado no banco do `DATABASE_URL`:

```bash
pnpm --filter @rumo/api... build
pnpm --filter @rumo/api partners:load prisma/data/partners.test.json
```

- `prisma/data/partners.test.json` tem só valores **inventados** e serve de modelo. Com `NODE_ENV=production`, a carga recusa arquivo fictício.
- Pode rodar de novo: não duplica. Taxa nova entra com `validFrom` de hoje em diante; a que já vale não muda.
- Taxas em pontos-base (1% = 100) e valores em centavos. `"active": false` tira o parceiro do comparador.
- `contactEmail` é quem recebe os pedidos das pessoas (M4-12). Sem ele, o parceiro não recebe pedido. Parceiro fictício só aceita e-mail de domínio reservado (ex.: `contato@parceiro.test`).

### Estado dos pedidos (M4-12)

Até a tela de administração (M7), a dupla muda o estado pelo terminal. O código do pedido vai no e-mail do parceiro:

```bash
pnpm --filter @rumo/api leads:status
pnpm --filter @rumo/api leads:status <código do pedido> in_conversation
```

- Sem nada, lista os pedidos abertos, sem dado da pessoa. Estados: `sent`, `in_conversation`, `contracted` e `gave_up`.
- `contracted` e `gave_up` encerram o pedido. Pedido que falhou no envio não muda de estado.

## Painel interno (admin)

Toda rota com endereço `admin/...` já exige papel de admin e segundo fator, e sai com dados pessoais mascarados. Quem está logado vem com `@CurrentAdmin()`. Como dar o papel e recuperar o acesso: [PAINEL-ADMIN.md](../../docs/PAINEL-ADMIN.md).

## Testes

`pnpm test` sobe um Postgres de verdade dentro do Node (PGlite), aplica as migrações e o `app-role.sql`, e roda tudo. Não precisa de Docker nem de internet, e funciona igual no Windows.

## Segurança do banco

- **E-mail (e depois telefone e textos livres):** cifrados na aplicação com AES-256-GCM (`src/common/crypto/field-cipher.ts`). A busca usa um índice cego (HMAC).
- **Troca de chave:**
  1. Acrescente `2:<nova>` em `DATA_ENCRYPTION_KEYS`.
  2. Mude `DATA_ENCRYPTION_CURRENT_KEY=2`.
  3. Os valores antigos continuam abrindo, e `needsRotation()` diz quais cifrar de novo.
- **Usuários do banco:** a API usa o `rumo_app`, que só lê e escreve dados. Só as migrações usam o dono do banco.
