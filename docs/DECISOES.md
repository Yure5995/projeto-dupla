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
- 2026-12-15 · Yure · Fatura do cartão (M1-01): compra **no dia do fechamento** já entra na fatura seguinte; fechamento ou vencimento em dia que não existe no mês (29, 30, 31) vira o último dia do mês; vencimento cai no mês do fechamento se `dueDay > closingDay`, senão no seguinte; a fatura leva o nome do mês em que fecha (`AAAA-MM`). Vencimento em fim de semana ou feriado não é ajustado. · É como os bancos brasileiros fazem (o dia do fechamento é o "melhor dia de compra"); feriado depende de cada banco.
- 2026-12-15 · Yure · Parcelamento (M1-02): parcelas iguais em centavos inteiros e **todos** os centavos que sobram da divisão vão para a 1ª parcela (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33); a 1ª parcela entra na fatura da compra e cada uma das seguintes na fatura do mês seguinte; de 1 a 99 parcelas, com pelo menos 1 centavo cada. · RNF-DAD-04 manda a sobra para a 1ª parcela; a soma sempre bate com o total.
- 2026-12-15 · Yure · Financiamento (M1-07): Price e SAC em inteiros. Juros do mês = saldo × taxa ao mês (pontos-base), arredondado para o centavo. Price: parcela fixa calculada com frações exatas em `bigint` e arredondada; a **última parcela acerta o saldo** (pode diferir alguns centavos, ou alguns reais em 30 anos). SAC: amortização fixa com a sobra de centavos na 1ª. Seguros (MIP, DFI), tarifas, TR e IOF ficam fora por enquanto. · Saldo sempre zera e a soma bate com o valor financiado; o CET completo entra com o comparador. A amortização da Price nunca passa do saldo: com valores de poucos centavos, o arredondamento pode quitar antes do prazo, e as parcelas que sobram ficam zeradas.
- 2026-12-15 · Yure · Fatura do cartão (M1-01): compra **no dia do fechamento** já entra na fatura seguinte; fechamento ou vencimento em dia que não existe no mês (29, 30, 31) vira o último dia do mês; vencimento cai no mês do fechamento se, já ajustado ao mês, for depois do fechamento, senão no seguinte (em fevereiro, fechamento 28 e vencimento 30 vencem em 30/03, nunca no dia do fechamento); a fatura leva o nome do mês em que fecha (`AAAA-MM`). Vencimento em fim de semana ou feriado não é ajustado. · É como os bancos brasileiros fazem (o dia do fechamento é o "melhor dia de compra"); feriado depende de cada banco.
