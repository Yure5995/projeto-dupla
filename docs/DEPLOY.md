# Deploy do Rumo (M0-12)

Web na **Vercel**, API no **Render**, banco no **Neon**. Por enquanto sem domínio próprio: os endereços são os
padrão (`*.vercel.app` e `*.onrender.com`), já com HTTPS. Nada aqui cria conta ou faz deploy sozinho: quem clica
é a pessoa dona das contas.

## Como as peças conversam

```
navegador ──HTTPS──> web (Vercel)  ──/api/*──>  API (Render)  ──>  Neon
                     rumo-homolog.vercel.app    rumo-api-homolog.onrender.com
```

A web repassa `/api/*` para a API (`rewrites` do `apps/web/next.config.ts`, que chega com o #110). Para o
navegador, tudo vem do endereço da web: os cookies de sessão ficam nele e não há chamada entre domínios. Por isso
a API roda com `AUTH_COOKIE_PATH_PREFIX=/api` (o cookie de renovação vai com `Path=/api/v1/auth`), como diz o
`docs/CONTRATO-LOGIN.md`.

## Ambientes

| Ambiente | Web | API | Banco |
|---|---|---|---|
| Local | `pnpm dev` | `pnpm dev` | branch do Neon de cada um |
| Homologação | Vercel, a cada merge na `main` | Render `rumo-api-homolog`, a cada merge na `main` | branch `homolog` do Neon |
| Produção | Vercel, projeto separado | Render `rumo-api`, deploy manual | branch `main` do Neon |

Em produção o código de login vai por e-mail pelo **Resend** (D-14, #118): com `NODE_ENV=production` a API não
aceita `MAIL_TRANSPORT=console`. A homologação usa `NODE_ENV=development` e mostra o código no log do Render,
o que serve para testar e não para gente de verdade.

## Passo a passo

### 1. Neon (banco)
1. No projeto do Neon, crie a branch **homolog** (Branches → New branch, a partir da `main`).
2. Na branch homolog, crie o papel `rumo_app` com o mínimo de permissão, como no ambiente local (o dono do banco
   fica só para as migrações).
3. Copie as duas connection strings (com `sslmode=require`): a do `rumo_app` e a do dono.

### 2. Resend (e-mail do código, só para a produção)
1. Crie a conta em https://resend.com (plano grátis).
2. **API Keys** → **Create API Key**, com permissão só de envio ("Sending access"). Copie a chave (`re_...`):
   ela aparece uma vez só. Ela vai no `RESEND_API_KEY` do serviço `rumo-api` no Render, nunca no git.
3. Remetente (`EMAIL_FROM`):
   - **Sem domínio próprio (agora):** use `Rumo <onboarding@resend.dev>`. Nesse modo o Resend **só entrega para o
     e-mail dono da conta do Resend**. Serve para testar a produção, não para outras pessoas entrarem.
   - **Com domínio (depois):** **Domains** → **Add Domain**, crie os registros DNS que o Resend mostrar e espere a
     verificação. Aí use um endereço do domínio, ex.: `Rumo <codigo@seudominio.com.br>`.

### 3. Render (API)
1. Render → **New** → **Blueprint** → escolha o repositório `projeto-dupla`. O Render lê o `render.yaml` da raiz e
   mostra o serviço `rumo-api-homolog`.
2. Preencha os valores que ele pede (os `sync: false`):
   - `DATABASE_URL`: a connection string do `rumo_app` (homolog).
   - `MIGRATION_DATABASE_URL`: a connection string do dono (homolog).
   - `DATA_ENCRYPTION_KEYS`: `1:` seguido de uma chave gerada com
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
   - `CORS_ORIGINS`: o endereço da web na Vercel (passo 4), ex.: `https://rumo-homolog.vercel.app`.
   - `ERROR_REPORT_URL`: deixe vazio por enquanto (veja "Monitoramento").
   No serviço `rumo-api` (produção), também `RESEND_API_KEY` e `EMAIL_FROM` (passo 2), com banco e
   `DATA_ENCRYPTION_KEYS` próprios. Ele não sobe sozinho a cada merge: use **Manual Deploy** quando quiserem
   publicar.
   `BLIND_INDEX_KEY` e `SESSION_TOKEN_KEY` o Render gera sozinho. **Não troque a do índice cego
   depois**: ninguém mais entraria na conta. A de criptografia troca só com os passos do
   [CHAVES-E-BACKUP.md](CHAVES-E-BACKUP.md); tirar a antiga antes da hora torna ilegíveis os dados já gravados.
3. **Apply**. O primeiro deploy instala, faz o build da API, roda as migrações e sobe. Confira
   `https://rumo-api-homolog.onrender.com/health`: tem que responder 200.
4. No plano grátis, o serviço dorme depois de 15 minutos parado; a primeira chamada depois disso demora uns
   30 segundos.

### 4. Vercel (web)
1. Vercel → **Add New** → **Project** → importe o repositório.
2. **Root Directory**: `apps/web`. O `apps/web/vercel.json` já diz como instalar (pnpm, da raiz do monorepo) e
   como montar (`turbo run build --filter=@rumo/web`, que monta antes os pacotes `motor` e `tipos`).
3. **Environment Variables** (Production e Preview):
   - `API_ORIGIN`: `https://rumo-api-homolog.onrender.com`
   - `NEXT_PUBLIC_AUTH_API`: `1` (ativa a API em desenvolvimento. O login usa a API em builds de produção.)
   - `ERROR_REPORT_URL`: opcional, o mesmo da API.
4. **Deploy**. Depois, volte no Render e coloque o endereço final da Vercel em `CORS_ORIGINS`.
5. A Vercel publica a `main` sozinha a cada merge (homologação) e gera uma prévia por PR.

### 5. Conferir o IP nos limites de login
A API limita pedidos de código por IP (`AUTH_CODES_PER_IP_PER_DAY`). Com a Vercel na frente do Render, há dois
proxies, por isso `TRUST_PROXY=2`. Depois do primeiro deploy, peça um código pela web e veja no log do Render se o
IP registrado é o seu (e não um IP da Vercel ou do Render). Se não for, ajuste `TRUST_PROXY` e anote aqui.

## Teto de gasto nas chaves (M7-14, RNF-SEG-41)
A API já tem os próprios tetos, que valem antes de qualquer cobrança:
- **IA:** `AI_DAILY_BUDGET_CENTS` (todo mundo, padrão R$ 5,00 por dia) e `AI_USER_DAILY_BUDGET_CENTS` (cada pessoa,
  padrão R$ 0,50 por dia). Passou, o assistente fica fora do ar até o dia seguinte. Hoje não sai nada para a IA
  (`AI_PROVIDER=off`).
- **Código de login por e-mail:** `AUTH_CODES_PER_EMAIL_PER_DAY`, `AUTH_CODES_PER_IP_PER_DAY` e
  `AUTH_CODES_PER_DAY_TOTAL` (padrão 2.000 por dia).

O teto **no painel do fornecedor** é a segunda trava, para o caso de a API errar ou a chave vazar. Quem tem a
conta liga uma vez:
1. **IA (depois da D-18, #193):** no console da AWS, **Billing → Budgets → Create budget**, valor mensal um pouco
   acima de 30 × `AI_DAILY_BUDGET_CENTS`, com aviso por e-mail em 80% e 100%. A chave da API fica num usuário do IAM
   que só pode chamar o modelo escolhido.
2. **Resend:** o plano grátis já para em 100 e-mails por dia. Num plano pago, ligar o aviso de uso no painel.
3. Anotar aqui a data e quem ligou cada um.

## Monitoramento de erros
Sem pacote novo, por enquanto: a API (`AllErrorsFilter`) e a web (`apps/web/instrumentation.ts`) mandam um POST
para `ERROR_REPORT_URL` a cada erro 500, com o tipo, a pilha, o serviço e a hora. Nunca vão o corpo da
requisição, a query ou dados de pessoa (RNF-SEG-39). A mensagem e a pilha passam antes pelo `scrubForLog`
(`apps/api/src/common/log-scrub.ts`), que tira e-mail, telefone, CPF, número de conta, token e código (M7-14). Sem a variável, os erros ficam só nos logs do Render e da
Vercel. Sugestão para depois: ligar num serviço de verdade (Sentry, Better Stack…) quando os dois escolherem,
numa decisão própria no `docs/DECISOES.md`.

## Variáveis (só os nomes)
- API: `apps/api/.env.example` e `render.yaml`.
- Web: `API_ORIGIN`, `NEXT_PUBLIC_AUTH_API` (no `apps/web/.env.example` do #110) e `ERROR_REPORT_URL` (opcional).
