# Desempenho e aviso de queda (M7-18)

Antes do beta, o Rumo tem que bater três metas do [REQUISITOS](REQUISITOS.md):

| Meta | Como medir | Onde |
|---|---|---|
| **RNF-DES-01** primeira tela útil em até 2,5 s num celular comum em 4G | LCP (o maior pedaço da tela que aparece) com a rede e o processador freados | `apps/web/e2e/desempenho/` |
| **RNF-DES-03** 95% das respostas da API em até 500 ms, fora as chamadas de IA | p95 de cada rota que mais abre | `apps/api/scripts/medir-api.mjs` |
| **RNF-DES-04** disponibilidade alvo de 99,5% no beta | rotina de 15 em 15 min que abre uma issue quando cai | `.github/workflows/disponibilidade.yml` |

Nenhuma medição chama a IA nem cria dado de verdade. Rode contra a **homologação** ([DEPLOY](DEPLOY.md)), nunca
contra produção com conta de cliente.

## 1. Primeira tela na web (RNF-DES-01)

O teste abre a página num celular de 390×844, com o "4G lento" do Lighthouse: 150 ms de atraso, 1,6 Mbit/s para baixar,
750 kbit/s para subir, processador 4× mais lento e sem cache (como quem abre pela primeira vez). Mede o LCP de
`/entrar`, `/termos` e `/privacidade`, que abrem sem login. Falha se alguma passar de 2,5 s.

```bash
# Contra a homologação (o jeito que vale para a meta):
cd apps/web
MEDIR_WEB_URL=https://<endereço da web na homologação> pnpm medir

# Sem endereço, ele faz o build e sobe a web na sua máquina (porta 3220):
pnpm medir
```

Precisa do navegador do Playwright (`pnpm exec playwright install chromium`, uma vez). Quem já tem o Chrome instalado
pode usar `PLAYWRIGHT_CHANNEL=chrome pnpm medir`. Este teste fica fora do `pnpm test:e2e` e do CI de propósito: o
resultado muda com a máquina e a rede, e só vale contra o endereço publicado.

## 2. Velocidade da API (RNF-DES-03)

O script chama cada rota várias vezes e mostra p50, p95, o maior tempo e os erros. Falha se alguma rota passar de
500 ms no p95 ou der erro. A **primeira chamada** sai separada: no plano grátis do Render a API dorme depois de 15 min
sem uso e leva até ~1 min para acordar. Esse tempo não conta no p95, mas está anotado abaixo.

```bash
# Só o /health:
node apps/api/scripts/medir-api.mjs --url https://<endereço da API na homologação>

# Com as telas que mais abrem (início, contas, lançamentos do mês, orçamento, categorias, perfil):
RUMO_TOKEN=<token de uma conta de teste> node apps/api/scripts/medir-api.mjs \
  --url https://<endereço da API na homologação> --vezes 50 --juntas 4
```

O token é o `accessToken` que o `POST /v1/auth/verify` devolve com `x-client: mobile`, de uma conta **de teste** na
homologação. Ele não aparece na saída. Confira o endereço antes de rodar: o token vai junto em cada chamada. `--vezes` é quantas chamadas por rota (padrão 30) e `--juntas` quantas ao mesmo
tempo (padrão 3, de 1 a 20).

## 3. Aviso quando o app cai (RNF-DES-04)

A rotina `App no ar` roda de 15 em 15 minutos na `main`. Ela chama cada endereço até 3 vezes, com folga para o Render
acordar. Se algum não responder, abre a issue **"App fora do ar"** com os endereços e a hora; o GitHub avisa quem
acompanha o repositório (e-mail e app). Quando tudo volta, ela comenta a hora e fecha a mesma issue. Enquanto estiver
fora, não abre outra. Ela só olha as issues que ela mesma abriu: uma issue com o mesmo título aberta por outra pessoa
não esconde o aviso verdadeiro.

Como ligar (em **Settings → Secrets and variables → Actions → Variables**):

| Variável | Valor |
|---|---|
| `MONITOR_URLS` | `https://<endereço da API na homologação>/health https://<endereço da web na homologação>/entrar` (separados por espaço) |
| `MONITOR_ENABLED` | `true` |

Para receber o aviso, cada um deixa o repositório em **Watch → All activity** (ou pelo menos Issues). Dá para rodar na
mão em **Actions → App no ar → Run workflow**.

Cuidados:

- O GitHub atrasa rotinas agendadas e às vezes pula uma. Isto é um aviso, não a medição oficial dos 99,5%. Para o
  número do beta, contem o tempo entre a issue abrir e fechar.
- Chamar a API de 15 em 15 min mantém o Render grátis acordado na maior parte do tempo. Isso é bom para o beta, mas
  esconde o tempo de acordar; por isso o script da API mede a primeira chamada separada.
- O repositório é público, então a rotina não gasta minutos pagos.

## Resultados

Anotem aqui cada medição contra a homologação (data, quem mediu, número). Se algo passar da meta, abram uma tarefa
para corrigir antes do beta.

| Data | Quem | O quê | Resultado | Meta |
|---|---|---|---|---|
| 22/12/2026 | Oman (local, não vale) | LCP `/entrar`, `/termos`, `/privacidade`, build local com 4G lento | 572, 452, 444 ms | ≤ 2.500 ms |
| 22/12/2026 | Oman (local, não vale) | API de teste (PGlite) com conta nova, 20 chamadas por rota | p95 maior: `/v1/home/summary` 80 ms | ≤ 500 ms |
| — | — | LCP na homologação | a medir | ≤ 2.500 ms |
| — | — | API na homologação | a medir | ≤ 500 ms |
| — | — | Primeira chamada com a API dormindo (Render grátis) | a medir | só anotar |
