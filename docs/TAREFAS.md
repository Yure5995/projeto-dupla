# Tarefas de M0, M1 e M2 (viram os cartões do Kanban)

Cada linha é uma tarefa de 1 a 2 dias, com uma branch e um PR. Os códigos de requisito vêm do `docs/REQUISITOS.md`.
**A** e **B** são as duas pessoas; quem é quem se decide na D-09.

Regra de divisão:
- **M0:** por camada. A fica com `api` e banco; B com `web` e pacotes compartilhados.
- **Do M1 em diante:** por área do produto, cada um de ponta a ponta, cada área na sua pasta.

Toda tarefa segue a **definição de pronto** (seção 5.1 do REQUISITOS).

## Decisões antes de qualquer código (os dois juntos)

| Cartão | Conteúdo |
|---|---|
| DEC-01 | D-05 (login), D-06 (banco e hospedagem), D-09 (quem é A e quem é B) |
| DEC-02 | D-12 (ferramentas) e D-14 (envio do código, monitoramento, agendador) |
| DEC-03 | D-13 (domínios da web e da API, por causa do cookie) |
| DEC-04 | D-15 (idioma dos nomes no código), pastas por área, uma migração por PR, D-16 (metas das métricas) |

## M0 Fundação

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M0-01 | Esqueleto do monorepo: workspaces, versões fixadas, TypeScript estrito, lint e formatação, scripts que rodam no Windows | RNF-QUA-01, 02, 06, 07 | DEC-02 | A (sozinho na raiz) |
| M0-01p | Fora do repositório, enquanto o M0-01 não entra: planilha de casos de teste do motor conferidos à mão e rascunho do modelo de dados | prepara RNF-MOT-04 e M2-01 | nenhuma | B |
| M0-02 | CI de verdade: lint, tipos, testes e build, em Ubuntu e Windows; alerta de dependências; verificador de segredos | RNF-QUA-05, 10, SEG-11, SEG-41 | M0-01 | A |
| M0-03 | `packages/tipos` e `packages/motor` configurados: dinheiro em centavos, arredondamento, datas no fuso de São Paulo, "hoje" vindo de fora, formato R$ | RNF-MOT-01..03, API-07, API-08, ACE-06, DAD-04, DAD-05 | M0-01 | B |
| M0-04 | API básica: `/v1`, Swagger, validação, formato único de erro, `/health`, logs filtrados, limite de requisições | RNF-API-01, 02, 04, 06, 09, SEG-04, SEG-39, SEG-42 | M0-01 | A |
| M0-05 | Web básica: App Router, manifesto do PWA, textos por área, componentes base, menu de 5 abas (só a estrutura), cabeçalhos de segurança | RNF-ACE-07, DES-02 (base), RF-NAV-01 (estrutura), SEG-22 | M0-01, M0-03 | B |
| M0-06 | Banco: ORM, migrações, usuários, consentimentos, ajudante de criptografia, eventos de uso, usuário de banco com o mínimo de permissão | RNF-SEG-02, 06, 15, OPE-05, DAD-12 | M0-04, DEC-01 | A |
| M0-07 | Login, parte 1: cadastro e código de uso único com limites | RF-CON-01, RNF-SEG-16, 17 | M0-06 | A |
| M0-08 | Login, parte 2: tokens, renovação com rotação, sair, continuar logado, "sair de todos" | RF-CON-02, RNF-API-05, SEG-18, 20 | M0-07 | A |
| M0-09 | Telas de cadastro, código, entrar e sair (pode começar com mock a partir do contrato em `tipos`); cookie seguro | RF-CON-01, 02, RNF-SEG-21 | M0-05, contrato do M0-07/08 | B |
| M0-10 | Recuperar acesso com confirmação no canal antigo e espera | RF-CON-03, RNF-SEG-19 | M0-08, M0-09 | A |
| M0-11 | Termos, privacidade, declaração de 18 anos, "que dados guardamos" | RF-CON-05, 06, RNF-SEG-06, 37 | M0-06, M0-09 | B |
| M0-12 | Homologação e produção, deploy automático da homologação, `.env.example`, monitoramento de erros, HTTPS | RNF-OPE-01..03, SEG-01, SEG-05 | M0-02, DEC-01, DEC-03 | B |
| M0-13 | Estrutura de testes: integração da API com banco de teste, teste de "outro usuário não acessa", Playwright com teste de login, axe | RNF-QUA-03, 04, 08, SEG-13, 14 | M0-08, M0-09 | A |

## M1a Motor do controle (antes do M2)

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M1-01 | Fatura certa: data da compra + fechamento e vencimento. Casos: dia 31, fevereiro, compra no dia do fechamento | RF-CAR-02, RNF-MOT-03, 04 | M0-03 | A |
| M1-02 | Parcelamento em centavos (sobra na 1ª parcela) distribuído pelas faturas | RF-CAR-03, RNF-DAD-04 | M1-01 | A |
| M1-03 | Custo do rotativo no pagamento parcial | RF-CAR-05 | M1-01 | A |
| M1-04 | Recorrência: gerar ocorrências num período (dia 31 em mês curto) | RF-LAN-06, RNF-DAD-08 | M0-03 | B |
| M1-05 | Saldos por conta e total; transferência não é gasto nem entrada; ajuste | RF-CTA-02..04, RNF-DAD-01, 03 | M0-03 | B |
| M1-06 | Retrato do mês: entra, sai, sobra, deve | RF-DIA-07 | M1-05 | B |

## M1b Motor do comparador (junto com M2/M3, pronto antes do M4)

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M1-07 | Financiamento Price e SAC | RF-CMP-02, RNF-MOT-04 | M0-03 | A |
| M1-08 | Juntar dinheiro com rendimento (taxa como premissa) | RF-CMP-01, 06 | M0-03 | A |
| M1-09 | Consórcio sem lance | RF-CMP-01, 02 | M0-03 | B |
| M1-10 | Consórcio com lance | RF-CMP-01 | M1-09 | B |
| M1-11 | Versão do motor publicada; cobertura de 90% exigida no CI | RNF-MOT-05, 06 | M0-02 | B |

Cada conta do motor fica em arquivo próprio. O único arquivo em comum é o `index.ts`, onde cada um só acrescenta linhas.

## M2 Controle: base

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M2-01 | **Modelo de dados do controle** (desenhado pelos dois, escrito por um só), conforme a seção 2.2 e RNF-DAD. Uma linha no `docs/DECISOES.md` | RNF-DAD-01..10 | M0-06, M1-01..05 | A (B revisa) |
| M2-02 | Categorias padrão; criar, renomear e ocultar | RF-CAT-01..03 | M2-01 | A |
| M2-03 | Contas com saldo inicial, saldo por conta e total, arquivar | RF-CTA-01, 02, 05 | M2-01, M1-05 | A |
| M2-04 | Lançamentos na API: criar, editar, apagar (lixeira), pago ou a pagar, vencimento, chave de idempotência. Serviço usado pelo cartão | RF-LAN-01, 02, 07, RNF-DAD-07, 09, 10 | M2-02, M2-03 | A |
| M2-05 | Tela de lançamentos: lista e formulário | RF-LAN-01, 02, 07 | M2-04 | A |
| M2-06 | Transferência entre contas e ajuste de saldo | RF-CTA-03, 04 | M2-04 | A |
| M2-07 | Contas recorrentes + agendador de tarefas | RF-LAN-06, RNF-DAD-08, 13 | M2-04, M1-04 | A |
| M2-08 | Cartão: limite, fechamento e vencimento (API e tela) | RF-CAR-01 | M2-01 | B |
| M2-09 | Compra no cartão vai para a fatura e gera as parcelas (chama o serviço de lançamentos) | RF-CAR-02, 03 | M2-08, M2-04, M1-02 | B |
| M2-10 | Tela de faturas: atual, próximas, limite disponível | RF-CAR-04 | M2-09 | B |
| M2-11 | Pagar fatura (total ou parcial, com aviso do rotativo) e estorno | RF-CAR-05, 06 | M2-10, M2-03, M1-03 | B |
| M2-12 | Botão "+" para lançamento rápido | RF-NAV-02 | M2-05, M2-09 | B |
| M2-13 | Diagnóstico, parte 1: etapas, objetivo primeiro, salvar e continuar, tempo de conclusão | RF-DIA-01, 05, 06, 08 | M2-01 | B |
| M2-14 | Diagnóstico, parte 2: renda, gastos fixos e dívidas viram dados do controle | RF-DIA-02..04, 09 | M2-13, M2-07 | A |
| M2-15 | Retrato do mês e Início parcial (saldo total, fatura, espaço para alertas) | RF-DIA-07, NAV-03 (parcial) | M1-06, M2-03, M2-10 | B |

Enquanto o M2-01 não entra, B pode adiantar o M1-09/10 ou as telas de cartão com mock, sem tocar no banco.

## Onde os dois podem se atropelar

| Ponto | Como evitar |
|---|---|
| Banco e migrações | Schema dividido por área; no máximo uma migração por PR; se a `main` ganhou migração nova, gerar a sua de novo, nunca editar a do outro |
| `package.json` e lockfile | Dependência nova só em PR pequeno e avisado; lockfile em conflito: fica o da `main` e reinstala |
| `packages/tipos` | Um arquivo por área; mudar contrato existente exige aviso em destaque no PR |
| `app.module.ts`, menu, layout, rotas | Só acrescentar no fim, nunca reorganizar; a estrutura da web tem um dono (B) |
| Lançamentos × cartão | A é dono da tabela e do serviço de lançamentos; B só chama o serviço |
| Diagnóstico × controle | B monta o fluxo (M2-13); A converte em dados reais (M2-14) |
| Lint e formatação | Fechados no M0-01; o formatador roda só nos arquivos alterados |
| M0 na raiz do repositório | O M0-01 é de uma pessoa só; a outra trabalha fora do repositório até ele entrar |

Até o M0-02 entrar, o CI não roda testes de verdade: a regra "só sobe se passar" ainda não protege nada.
