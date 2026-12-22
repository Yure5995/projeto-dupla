# Web do Rumo

A interface em Next.js App Router usa TypeScript e os pacotes compartilhados. A prévia apresenta as cinco abas com dados de exemplo e abre sem backend, banco ou arquivo de ambiente.

## Rodar no CMD do Windows

Use Node.js 24. A partir da raiz do repositório, rode:

```cmd
pnpm install --frozen-lockfile
pnpm --filter @rumo/web dev
```

Abra http://127.0.0.1:3000. O script monta os pacotes compartilhados antes de iniciar o Next.js.

Na aba **Mais**, use **Entrar** para abrir o login (M0-09): e-mail, código de 6 números, aceite dos termos e declaração de 18 anos quando a conta é nova, e saída, como manda a D-05 e o `docs/CONTRATO-LOGIN.md`.

- **Sem a API (padrão no `pnpm dev`):** o login usa o mock da seção 7 do contrato. O código é `000000`, um e-mail que começa com `novo` é conta nova, `999999` é código vencido e um e-mail que começa com `limite` simula o limite de pedidos. No build de produção o mock nunca liga: o login sempre chama a API.
- **Com a API:** suba a API (`pnpm --filter @rumo/api dev`) e crie `apps/web/.env.local` com `NEXT_PUBLIC_AUTH_API=1`. A web repassa `/api/*` para `http://127.0.0.1:3333` (a API usa `AUTH_COOKIE_PATH_PREFIX=/api`, como no `apps/api/.env.example`) (troque com `API_ORIGIN`), então os cookies ficam no endereço da web. O código chega pelo e-mail configurado na API (em desenvolvimento, aparece no log da API).

Na aba **Mais**, a seção **Privacidade e termos** abre os Termos de uso, a Política de privacidade e a página **Que dados guardamos** (tarefa #19). Os textos ainda são rascunho e ficam em `src/legal/content.ts`, com a versão de cada documento. Para ver o aceite dos termos e a declaração de 18 anos, entre com um e-mail que comece com `novo`.

O **painel interno** (M7-04) fica em `/painel`, fora das abas e sem link no app. Sem a API, use o código `000000` para o e-mail, `123456` para o app autenticador e `TESTE` para o cadastro; um e-mail que começa com `novo` simula o primeiro acesso. Com a API, veja como dar o papel de admin em [PAINEL-ADMIN.md](../../docs/PAINEL-ADMIN.md).

As **métricas das hipóteses** (M7-06) ficam em `/painel/metricas`. Sem a API, mostram números de exemplo.

O manifesto e os ícones definem a base do PWA. O cache para uso sem internet fica para a etapa posterior prevista nos requisitos.

