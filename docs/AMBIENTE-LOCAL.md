# Ambiente de desenvolvimento do Rumo

Cada pessoa prepara seu próprio banco e suas próprias credenciais. A configuração fica registrada nos cartões [Yure #170](https://github.com/Yure5995/projeto-dupla/issues/170) e [Oman #171](https://github.com/Yure5995/projeto-dupla/issues/171). Registre no cartão apenas a etapa concluída, o resultado do teste e o bloqueio, se houver.

## 1. Prepare os arquivos locais

1. Use Node 24 e a versão de pnpm indicada no `package.json`. Na raiz, rode `pnpm install --frozen-lockfile`.
2. Se ainda não existirem, copie `apps/api/.env.example` para `apps/api/.env` e `apps/web/.env.example` para `apps/web/.env.local`. Preserve os arquivos já preenchidos.
3. Rode `git check-ignore apps/api/.env apps/web/.env.local`. Os dois caminhos devem aparecer. Credenciais, URLs com senha, códigos de login e capturas com esses valores ficam fora do Git, das issues e das conversas.

## 2. Crie o banco individual no Neon

1. Abra o [console do Neon](https://console.neon.tech/), crie um projeto ou banco de desenvolvimento próprio e confirme o nome da base antes de migrar. Use dados fictícios.
2. No botão **Connect**, selecione esse banco e o papel dono, use a conexão direta e guarde a URL em `MIGRATION_DATABASE_URL` no `apps/api/.env`. Preserve a configuração de SSL fornecida pelo Neon. [Conectar ao Neon](https://neon.com/docs/connect/connect-from-any-app)
3. Na raiz do repositório, execute `pnpm --filter @rumo/api db:deploy`. No SQL Editor, conectado à mesma base como dono, rode [app-role.sql](../apps/api/prisma/sql/app-role.sql). Defina uma senha própria para `rumo_app` e monte `DATABASE_URL` com este papel e a mesma base. Se editar a URL à mão, codifique caracteres reservados da senha.
4. Configure `SHADOW_DATABASE_URL` com uma base separada apenas quando precisar gerar migrações com `db:migrate`. Para aplicar as migrações existentes e rodar o app, ela pode ficar sem valor.

## 3. Gere as chaves locais do app

Se o ambiente já contém dados, preserve as chaves vigentes. Para um ambiente novo, rode o comando abaixo três vezes no seu próprio terminal. Cada execução produz 32 bytes aleatórios em Base64. Copie os valores diretamente para o arquivo local.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

| Campo em `apps/api/.env` | Valor |
| --- | --- |
| `DATA_ENCRYPTION_KEYS` | `1:` seguido da primeira chave |
| `DATA_ENCRYPTION_CURRENT_KEY` | `1` |
| `BLIND_INDEX_KEY` | Segunda chave |
| `SESSION_TOKEN_KEY` | Terceira chave |

## 4. Rode e valide sem envio externo

1. No `apps/api/.env`, use `PORT=3333`, `CORS_ORIGINS=http://127.0.0.1:3000`, `TRUST_PROXY=0`, `AUTH_COOKIE_PATH_PREFIX=/api` e `MAIL_TRANSPORT=console`.
2. No `apps/web/.env.local`, use `NEXT_PUBLIC_AUTH_API=1` e `API_ORIGIN=http://127.0.0.1:3333`. Este arquivo da web recebe apenas as opções do frontend e a URL da API.
3. Na raiz, gere o cliente do banco e compile os pacotes compartilhados. Sem o primeiro comando, a API não sobe numa cópia nova. Repita os dois quando a `main` trouxer mudanças no banco ou nos pacotes.

```sh
pnpm --filter @rumo/api db:generate
pnpm --filter @rumo/motor... build
```

   Depois, suba a API e a web juntas com `pnpm dev`, ou cada uma no seu terminal:

```sh
pnpm --filter @rumo/api dev
pnpm --filter @rumo/web dev
```

4. Confira a [API](http://127.0.0.1:3333/health) e o [proxy da web](http://127.0.0.1:3000/api/health). Abra a [tela de login](http://127.0.0.1:3000/entrar), peça um código usando um endereço fictício e conclua o login com o código exibido no terminal da API.

## 5. Ative o envio real com o Resend

1. Na conta do Resend a que você tem acesso, abra **API Keys** e crie sua própria chave de envio com permissão **Sending access**. Restrinja ao domínio de teste quando disponível. Guarde a chave diretamente em `RESEND_API_KEY` no `apps/api/.env`. [Gerenciar chaves no Resend](https://resend.com/docs/dashboard/api-keys/introduction)
2. Defina `EMAIL_FROM` com um remetente do domínio verificado e use `MAIL_TRANSPORT=resend`. Se ainda não houver um domínio verificado, `onboarding@resend.dev` serve para testar com o e-mail da conta Resend. O envio para outros destinatários exige um domínio verificado e acesso ao DNS. [Domínios verificados](https://resend.com/docs/dashboard/domains/introduction) · [Limite do remetente de teste](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
3. Reinicie a API. Na tela de login, peça o código para uma caixa de teste que você controla, confirme a chegada do e-mail e conclua o login. Se o código só funcionar em modo console, registre o teste do localhost como concluído e o envio pelo Resend como pendente no cartão.

## Hospedagem

Render e Vercel entram na configuração de homologação e produção. Para deploy, siga o [PR de configuração da hospedagem](https://github.com/Yure5995/projeto-dupla/pull/116). Credenciais desses ambientes ficam nas configurações protegidas de cada serviço. Ao desenvolver no localhost, use exclusivamente o banco e as chaves de desenvolvimento.
