# Painel interno: quem entra e como (M7-02)

Regras do papel de admin e contrato das rotas para a tela (M7-04). Texto para a pessoa vem em `message`, como no
[contrato do login](CONTRATO-LOGIN.md).

## Como funciona

- **Papel no servidor.** Fica na tabela `admins` e é conferido no banco a cada chamada. O cookie só diz qual é a
  sessão. Retirar o papel vale na chamada seguinte.
- **Login separado.** O painel tem cookie próprio (`rumo_admin`, só para `/v1/admin`, some ao fechar o navegador). A
  sessão do app não abre o painel, e a do painel não abre o app.
- **Segundo fator obrigatório.** App autenticador (TOTP): 6 números, 30 segundos, aceita relógio até 30 segundos
  adiantado ou atrasado. Cada código vale uma vez. Com 5 erros seguidos, trava por 15 minutos.
- **Sessão curta.** Cai com 15 minutos sem uso e, mesmo em uso, 4 horas depois de entrar. Até completar o segundo
  fator, a sessão dura 10 minutos e só serve para isso.
- **"Mostrar" grava antes de revelar.** Dado pessoal só sai sem máscara pelo `RevealService`, que grava na auditoria
  (`admin_access`) quem viu, de quem é o dado e o nome do campo, nunca o valor. Se não gravar, dá erro e nada aparece.
- **Tudo fechado por padrão.** Toda rota com endereço `admin/...` exige as três coisas sem ninguém marcar nada, e a
  resposta sai com `email`, `phone`, `cpf` e `personName` mascarados. Nome de pessoa precisa usar o campo
  `personName`. Resposta que não é JSON (como CSV) não passa pela máscara.

## Rotas

| Rota | Corpo | Sucesso | Erros próprios |
|---|---|---|---|
| `POST /v1/auth/code` | `{ email }` | `202`, a mesma do app | `429 too_many_requests` |
| `POST /v1/admin/login` | `{ email, code }` | `200 { nextStep }` + cookie. `nextStep`: `second_factor_setup` ou `second_factor` | os do código do e-mail; `403 admin_only` |
| `POST /v1/admin/second-factor/setup` | `{ setupCode }` | `200 { secret, otpauthUrl }`, só nesta resposta | `400 invalid_setup_code`, `409 second_factor_already_set`, `429 too_many_attempts` |
| `POST /v1/admin/second-factor/confirm` | `{ code }` | `204` + cookie novo: já está dentro | `400 invalid_code`, `400 invalid_setup_code`, `409 second_factor_setup_required`, `429 too_many_attempts` |
| `POST /v1/admin/second-factor` | `{ code }` | `204` + cookie novo: já está dentro | `400 invalid_code`, `409 second_factor_setup_required`, `429 too_many_attempts` |
| `GET /v1/admin/me` | — | `200 { email, sessionExpiresAt }`, e-mail mascarado | — |
| `POST /v1/admin/me/email/reveal` | nenhum | `200 { email }`, sem máscara; cada chamada grava na auditoria | — |
| `POST /v1/admin/logout` | nenhum | `204` | nenhum |
| `GET /v1/admin/metrics?cohorts=8&months=6` | — | `200` com as métricas das hipóteses (veja abaixo) | `400` se `cohorts` sair de 1 a 26 ou `months` de 1 a 12 |

Qualquer rota do painel pode responder `401` (`unauthenticated`, `session_expired`, `session_revoked`: voltar ao
login) ou `403 second_factor_required`. Não existe renovação: venceu, entra de novo.

Na tela de cadastro, desenhe o QR code no próprio navegador. O `otpauthUrl` leva o segredo: não pode ir para um site
que gera QR code, para o log nem para o armazenamento do navegador.

## Encaminhamentos e parceiros (M7-07)

Rotas para a tela do M7-08. Todas seguem as regras acima: sessão do painel com segundo fator e e-mail mascarado
(inclusive o `contactEmail` do parceiro). Cada mudança vai para o log de auditoria na mesma transação; ver a lista de
pedidos também grava quem viu o pedido de quem.

| Rota | Corpo | Sucesso | Erros próprios |
|---|---|---|---|
| `GET /v1/admin/partner-leads?status=&partnerId=&limit=&cursor=` | — | `200 { items, nextCursor }`, do mais novo para o mais antigo. Cada item: `id`, `partner { id, name }`, `path`, `status`, `revoked`, `createdAt`, `sentAt`, `closedAt`. Nada da pessoa | `400` filtro inválido |
| `PATCH /v1/admin/partner-leads/:id` | `{ status }`: `sent`, `in_conversation`, `contracted` ou `gave_up` | `200` com o pedido. Contratado e desistiu encerram; voltar atrás reabre | `404 not_found`, `409 lead_not_sent`, `409 lead_other_open` |
| `GET /v1/admin/partners` | — | `200 { items }`. Cada parceiro com `active` e `terms`; `current: true` marca a taxa que vale hoje para cada bem | — |
| `POST /v1/admin/partners` | `{ key, kind, name, fictitious, contactEmail?, terms: [...] }` | `201` com o parceiro | `409 partner_key_taken`, `422 repeated_terms`, `422 real_email_in_fictitious`, `422 fictitious_in_production` |
| `PATCH /v1/admin/partners/:id` | ao menos um de `{ name, contactEmail, active }` | `200` com o parceiro | `404 not_found`, `422 real_email_in_fictitious` |
| `PUT /v1/admin/partners/:id/terms` | uma linha de taxas, nos campos do arquivo de carga | `201` quando entrou uma data nova; `200` quando corrigiu uma data futura ou já estava igual | `404 not_found`, `409 terms_already_valid`, `422 terms_kind_mismatch` |

Taxas seguem a regra da carga: a linha que já vale não muda. Para trocar uma taxa, cadastre outra com data de hoje em
diante; a antiga fica no histórico. Taxas em pontos-base (1% = 100) e valores em centavos. A tela mostra em R$.

## Amostra de conversas da IA (M7-09)

| Rota | Corpo | Sucesso | Erros próprios |
|---|---|---|---|
| `GET /v1/admin/conversation-sample` | — | `200 { items }`, até 5 conversas sorteadas. Cada uma: `messages`, com `role` (`user` ou `assistant`), `text` mascarado e `sources`. Sem id, pessoa nem data | `429` depois de 10 por minuto |

- **Auditoria antes de ler.** Cada conversa sorteada grava um `admin_access` com quem viu, de quem é e o código da
  conversa. Se não gravar, dá erro e nenhum texto é lido.
- **Marcadores.** Nome, e-mail, telefone, documento, conta, valor (todo número, também por extenso), código e link
  saem trocados antes de sair da API. Não existe "Mostrar" para isso.
- **O que ainda pode passar:** primeiro nome de outra pessoa escrito em minúsculas, ou sozinho no começo da frase, e
  o assunto da conversa. A tela avisa para não copiar o texto.

## Tela (M7-04)

Fica em `/painel`, fora das 5 abas e sem link no app. O `AdminPanel` (layout de `/painel`) mostra a entrada ou, para
quem já entrou, o menu com a tela pedida.

**Tela nova do painel (M7-06, M7-08):**
1. Crie `apps/web/app/painel/<tela>/page.tsx` e acrescente a linha em `menuItems`, no `apps/web/src/admin/copy.ts`.
2. Passe todo erro da API pelo `closedBy` do `useAdmin()`: se a sessão acabou, ele volta para a entrada.
3. Para dado pessoal, use o `MaskedValue`. Ele precisa de uma rota `POST` própria na API que chame o `RevealService`.
   O dado se esconde de novo depois de 1 minuto.

**Encaminhamentos e parceiros (M7-08):** `/painel/encaminhamentos` e `/painel/parceiros`, com o cliente em
`apps/web/src/admin/partners/` e os textos em `partners/copy.ts`. Chamam as rotas do M7-07; fora de produção, sem
`NEXT_PUBLIC_AUTH_API=1`, usam dados de exemplo no mesmo formato. A tela mostra taxa em % e valor em R$ e converte
para pontos-base e centavos antes de enviar. Os formulários não são controlados: se a API recusar, o que foi digitado
fica na tela. O e-mail de contato do parceiro aparece mascarado e não tem "Mostrar", porque a API não tem rota para
revelar esse campo.

**Amostra de conversas (M7-09):** `/painel/conversas`, em `apps/web/src/admin/conversations/`. Só sorteia quando a
pessoa clica: abrir a tela não mostra nem registra nada.

## Métricas das hipóteses (M7-05)

`GET /v1/admin/metrics` devolve só números somados, sem quem. Turma é a semana do cadastro (`cohort`, a segunda-feira,
em São Paulo); a lista vem da turma mais nova para a mais antiga, e os meses do atual para o mais antigo. Toda taxa
vem com `count`, `rate` (fração de 0 a 1) e `target` (a meta da D-16). `rate` é `null` quando a base tem menos de 30
pessoas (`minPeople`). `final: false` quer dizer que o número ainda pode subir (turma nova ou mês corrente).

- **Por turma:** `signups`; `diagnosisIn7Days` (concluiu o diagnóstico em até 7 dias depois do cadastro);
  `activeInWeek4` (fez uma ação nos dias 21 a 27 depois do cadastro); `pathChange` (de quem escolheu um plano,
  `planners`, quantos já trocaram de caminho).
- **Por mês:** `active` (fez pelo menos uma ação no app); `premiumClicks` (escolheu um dos planos do Premium, qualquer um; sobre os ativos); `leadsSent`; `contracts`;
  `contractsPerPlan` (sobre os primeiros planos escolhidos no mês, `plans`); `contractsPerActive`.

Os nomes das métricas na tela ficam com a web (M7-06).

## Dar, refazer e retirar o papel

Não existe rota para isso. É um script, rodado por quem tem a senha do **dono do banco**: o usuário da API não tem
permissão para criar admin, mesmo que alguém invada a API.

1. A pessoa cria a conta normal no app.
2. Crie um arquivo **fora do repositório** com `MIGRATION_DATABASE_URL`, `DATA_ENCRYPTION_KEYS`,
   `DATA_ENCRYPTION_CURRENT_KEY` e `BLIND_INDEX_KEY` do ambiente certo.
3. Na raiz do projeto, num terminal (no Windows, o PowerShell):

   ```sh
   pnpm --filter @rumo/api... build
   node --env-file=CAMINHO_DO_ARQUIVO apps/api/dist/scripts/admins.js conceder
   ```

4. Confira o banco na primeira linha e digite o e-mail da conta. Aparece o **código de cadastro**, que vale 24 horas.
   Passe por ligação ou ao vivo, nunca por e-mail: ele existe para que quem roubou o e-mail não consiga cadastrar o
   próprio celular.
5. A pessoa entra no painel, digita o código de cadastro, lê o QR code e confirma com um código do app.
6. Apague o arquivo do passo 2.

| Comando | Para quê |
|---|---|
| `conceder` | Dá o papel e mostra o código de cadastro |
| `redefinir` | **Perdeu o celular.** Apaga o segundo fator, encerra as sessões do painel e mostra outro código de cadastro |
| `retirar` | Tira o papel, apaga o segundo fator e encerra as sessões do painel |

**Perdeu o celular?** Não há código reserva, pergunta secreta nem e-mail que pule o segundo fator. Depois do
`redefinir`, a conta não abre nada no painel até cadastrar outro celular. Antes de rodar, confirme por ligação ou ao
vivo que é mesmo a pessoa.

## Tela de métricas (M7-06)

Fica em `/painel/metricas`, no menu do painel, e lê `GET /v1/admin/metrics` (M7-05). Cada métrica da seção 8 do
`REQUISITOS.md` aparece num cartão com a meta da D-16, um gráfico de barras por período (a linha tracejada é a meta) e
uma tabela com o período, a taxa, o número, a base e a situação. A tabela é a alternativa em texto do gráfico, e o
gráfico tem um resumo para leitor de tela. Taxa `null` aparece como "—" e "Menos de 30 pessoas"; número com
`final: false` aparece mais claro e com "até agora". Dá para escolher de 4 a 26 turmas e de 3 a 12 meses. Os nomes
das métricas ficam em `apps/web/src/admin/copy.ts`. Sem a API, a tela usa números de exemplo no mesmo formato
(`apps/web/src/admin/metrics-data.ts`).

## Ao publicar

Depois de aplicar a migração, rode de novo o `apps/api/prisma/sql/app-role.sql` como dono do banco. É ele que tira da
API a permissão de criar admin.
