# Decisões da dupla

Tudo que foi combinado e afeta os dois: formato de API, nomes de tabela, bibliotecas, padrões de pasta, regras de negócio.
Antes de decidir algo assim, leia aqui. Depois de decidir, **adicione uma linha no fim** (nunca apague as antigas;
se mudar de ideia, escreva uma nova linha dizendo o que substitui).

Formato: `AAAA-MM-DD · quem · decisão · por quê`

---

- 2026-12-15 · dupla · Fluxo: toda tarefa numa branch `<nome>/<tarefa>`, entra na `main` só por PR com "Squash and merge". · Evitar que um suba por cima do outro.
- 2026-12-15 · dupla · Atualizar branch com `git merge origin/main` (não rebase) e nunca usar push forçado. · Ninguém perde commit por engano.
- 2026-12-15 · Yure · D-09: Yure é a pessoa **A** (API e banco); Oman é a **B** (web e pacotes compartilhados). · Dividir o M0 por camada sem os dois mexerem nos mesmos arquivos.
- 2026-12-15 · Yure · D-12: ferramentas da seção 2.1 do REQUISITOS (pnpm + Turborepo, fnm, Prisma, Zod, tsup, Vitest, Playwright, ESLint + Prettier, lefthook, changesets). · Funcionam iguais no Mac e no Windows.
- 2026-12-15 · Yure · D-05: login por código de uso único enviado por e-mail, sem senha. Passkey opcional depois. · Mais barato e mais seguro que SMS.
- 2026-12-15 · Yure · D-06: Postgres no Neon (um banco de desenvolvimento por pessoa), web na Vercel, API no Render. · Neon cria banco por pessoa fácil e evita Docker no Windows.
- 2026-12-15 · Yure · Visual: o app segue o protótipo do Rumo (arquivo do Rumo Kids), com as regras de `docs/DESIGN.md`. · Manter a mesma cara entre Kids, Adulto e 60+.
- 2026-12-15 · Yure · D-15: nomes no código e no banco em **inglês** (arquivos, funções, tipos, tabelas, colunas, variáveis de ambiente, chaves de JSON da API, códigos de erro). Ficam em **português** os textos que a pessoa lê (telas, mensagens de erro), os comentários, os commits e os PRs. · Padrão das bibliotecas e ferramentas; o produto continua todo em português.
- 2026-12-15 · yure · Código tem que rodar em Mac, Windows e Linux (regras na seção "Mac + Windows" do `CLAUDE.md`). · Um de nós usa Mac e o outro Windows, e o servidor é Linux.
- 2026-12-15 · Yure · Contrato do login (rotas `/v1/auth/*`, cookies `httpOnly`, códigos de erro, schemas e regras do mock) em `docs/CONTRATO-LOGIN.md`. Mudança só por PR com os dois. · O Oman faz a tela (M0-09) com mock enquanto a API (M0-07/08) não fica pronta.
- 2026-12-15 · Yure · Testes de "outro usuário não acessa" (M0-13): toda rota fechada da API precisa de um caso em `apps/api/test/ownership.test.ts` (a Bia tenta ver ou mexer no que é da Ana). O teste descobre as rotas no próprio Nest e **falha no CI** se aparecer rota fechada sem caso. Para testes novos da API, use `apps/api/test/support/test-app.ts` (`startTestApp()` e `signIn()`). · RNF-SEG-14 vira regra automática, sem depender de lembrar na revisão.
- 2026-12-15 · Yure · Modelo de dados do controle (M2-01, `apps/api/prisma/schema/finance.prisma`): os dados pertencem a um **espaço** (hoje um por pessoa, prepara o "modo Casa"); lançamento = `kind` (os mesmos 5 do `@rumo/tipos`) + data de competência + `paid`, e o valor fica nos **movimentos** (centavos com sinal, `bigint`, com a data de caixa e a fatura no cartão); pagamento de fatura é transferência; parcela = um lançamento por parcela ligado à compra parcelada; recorrência guarda a regra do `recurrenceRuleSchema`; lixeira por `deletedAt`, `version` para o 409, chave de idempotência e histórico de mudanças. O banco também recusa dado errado (CHECK: movimento zero, dia do cartão, mês da fatura). Para apagar um espaço, primeiro os lançamentos, numa transação. · Segue a seção 2.2 e o formato que o motor já usa, para a API e o motor falarem a mesma língua.
- 2026-12-15 · Yure · Espaço e categorias (M2-02): o espaço da pessoa é criado na **primeira vez que ela usa o controle** (`SpacesService.personalSpaceId`), não no cadastro, já com as categorias padrão copiadas para ele (nome editável, `systemKey` fixa). Toda rota do controle pega o espaço por aí, nunca por id vindo da tela. Categoria nunca é apagada, só ocultada; nome não se repete entre irmãs do mesmo tipo; subcategoria tem um nível só e herda o tipo da principal. · Contas, lançamentos e cartão (M2-03 em diante, inclusive M2-08 do Oman) usam o mesmo `SpacesService`.
