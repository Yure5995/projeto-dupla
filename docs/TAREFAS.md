# Tarefas de M0, M1 e M2 (viram os cartões do Kanban)

Cada linha é uma tarefa de 1 a 2 dias, com uma branch e um PR. Os códigos de requisito vêm do `docs/REQUISITOS.md`.
**A** e **B** são as duas pessoas; quem é quem se decide na D-09.

> **Desde 02/01/2027, Yure faz todas as tarefas que faltam**, de A, de B e dos dois. As colunas de dono abaixo ficam como histórico. Oman cuida da parte empresarial.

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
| DEC-05 | Fechar a **D-04**: o WhatsApp entra no MVP? Se sim, abrir já a verificação da empresa na Meta, que demora semanas. Se não, os cartões M5-09 a M5-13 e M6-07 saem do MVP |
| DEC-06 | Fechar a **D-07**: comissão de consórcio e de financiamento, a partir da conversa com parceiros autorizados; e contratar o advogado que revisa comparador, contrato e comissão. Demora semanas, então começa já, em paralelo ao código |
| DEC-07 | Fechar a **D-17** (CPF: a proposta é não coletar no MVP), a **D-08** (se o teste manual com 30 pessoas vai acontecer) e como o pedido da pessoa chega ao parceiro (e-mail ou outro jeito) |
| DEC-08 | Decidir onde guardar foto e PDF de comprovante, com custo e LGPD, ou tirar do MVP (⏬) |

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
| M2-16 | Tela de categorias: lista de gasto e de entrada com subcategorias, criar, renomear, trocar ícone e cor, ocultar e mostrar de novo (combinado no #83) | RF-CAT-01..03 | M2-02 | A |
| M2-17 | Tela de contas: cadastrar conta com saldo inicial, ver o saldo de cada uma e o total, ajustar o saldo e arquivar; a aba Controle troca os valores de exemplo pelos dados de verdade. A API já existe (`/v1/accounts`, M2-03 e M2-06). Hoje quem entra não consegue criar conta pela web | RF-CTA-01, 02, 04, 05 | M2-03, M2-06 | B |
| M2-18 | Tela de contas recorrentes: cadastrar, ver, editar ("só esta" ou "esta e as próximas") e apagar. A API já existe (`/v1/recurrences`, M2-07) | RF-LAN-06, RNF-DAD-08 | M2-07 | A |
| M2-19 | Tela de segurança na aba Mais: aparelhos conectados, sair de um ou de todos, trocar o e-mail com os dois códigos e cancelar a troca. A API já existe (M0-08 e M0-10) | RF-CON-03, RNF-SEG-18, 19 | M0-08, M0-10 | B |
| M2-20 | Perfil: nome e cidade na API e na tela (uma migração), com linha no mapa de dados | RF-CON-09 | M0-06 | A |
| M2-21 | Teste de ponta a ponta (Playwright): cadastro → conta → lançamento → saldo no Início | RNF-QUA-04 | M2-17, M2-15 | A |
| M2-22 | Filtro `recurrenceId` em `GET /v1/entries`, usado pela tela de contas recorrentes (sugestão do Oman no #267) | RF-LAN-06, RNF-API-08 | M2-18 | A |

Enquanto o M2-01 não entra, B pode adiantar o M1-09/10 ou as telas de cartão com mock, sem tocar no banco.

## M3a Controle: dia a dia

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M3-01 | Motor: quanto ainda pode gastar no mês e por dia, e sugestão de orçamento pela média dos últimos 3 meses | RF-ORC-01, 05 | M1-06 | A |
| M3-02 | Orçamento na API: limite por categoria no mês, copiar o mês anterior e "quanto ainda posso gastar" (uma migração) | RF-ORC-01, 03, 04, 05 | M3-01, M2-04 | A |
| M3-03 | Alertas numa rota só, que o Início lê: orçamento em 80% e 100% e saldo previsto negativo | RF-ORC-03, RF-FLX-02 | M3-02, M3-06 | A |
| M3-04 | Tela de orçamento: limites por categoria, barras de progresso, copiar o mês anterior e aceitar a sugestão | RF-ORC-01, 03, 04, 05 | M3-02, M2-05 | A |
| M3-05 | Motor: saldo previsto dia a dia nos próximos 30 dias (recorrências, faturas e parcelas) e o primeiro dia negativo | RF-FLX-01, 02, 04 | M1-02, M1-04, M1-05 | A |
| M3-06 | Fluxo de caixa na API: previsão de 30 dias com os dados reais da pessoa | RF-FLX-01, 02, 04 | M3-05, M2-07, M2-09 | A |
| M3-07 | Tela do fluxo de caixa: gráfico dos 30 dias e aviso do dia em que o saldo fica negativo | RF-FLX-01, 02 | M3-06 | A |
| M3-08 | ⏬ Simular "e se": um gasto extra ou uma entrada a mais, e ver o efeito na previsão | RF-FLX-05 | M3-07 | A |
| M3-09 | Contas a pagar e a receber na API: o mês por vencimento, atrasadas e marcar pago com a data (chama o serviço de lançamentos) | RF-CAL-01..03 | M2-04, M2-07 | B |
| M3-10 | Tela do calendário: o que vence e o que entra, atrasadas em destaque, pagar ou receber em um toque | RF-CAL-01..03 | M3-09 | B |
| M3-11 | Motor: dívidas, com juros por mês, parcelas restantes, peso na renda e qual custa mais caro | RF-DIV-01, 02 | M0-03 | B |
| M3-12 | Dívidas na API e na tela (a tabela nasce no M2-14) | RF-DIV-01, 02 | M3-11, M2-14 | B |
| M3-13 | Início completo: saldo total, quanto ainda pode gastar, próximas contas, fatura e alerta | RF-NAV-03 | M2-15, M3-02, M3-03, M3-09 | B |
| M3-14 | Lembrete de conta a vencer por e-mail, pelo agendador (uma migração para não mandar duas vezes) | RF-LEM-01 | M3-09, M2-07, D-14 | B |

Divisão do REQUISITOS.md: A em orçamento e fluxo de caixa, B em contas a pagar, dívidas, Início e lembrete. Cada um faz a sua parte de ponta a ponta (motor, API e tela). O M3-03 junta os alertas numa rota só para o Início (M3-13) ler sem conhecer cada área. O M3-14 espera a D-14 (serviço de e-mail). As migrações do M3-02 e do M3-14 vão em PRs separados (uma por PR).

## M3b Controle: análise

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M3-15 | Leitores de extrato na API: OFX protegido contra XML malicioso e CSV em que a pessoa diz qual coluna é data, valor e descrição; os dois devolvem as mesmas linhas (data, centavos, descrição, identificador do banco) | RF-LAN-03, RNF-SEG-24 | M2-04 | A |
| M3-16 | Importação na API: enviar o arquivo (só OFX e CSV, conferidos pelo conteúdo, até 10 MB), prévia, confirmar criando os lançamentos pelo serviço de lançamentos, sem duplicar o mesmo extrato (uma migração: importação e item importado) | RF-LAN-03, 05, RNF-SEG-23 | M3-15 | A |
| M3-17 | Sugerir a categoria de cada item importado (regras da pessoa e o que ela já usou para a mesma descrição) e ⏬ criar regra a partir de uma correção (uma migração: regra de categoria) | RF-LAN-04, 11 | M3-16 | A |
| M3-18 | Tela de importação: escolher o arquivo, indicar as colunas do CSV, prévia com a categoria sugerida, corrigir e confirmar | RF-LAN-03..05 | M3-16, M3-17 | A |
| M3-19 | Tags livres no lançamento: API, campo no formulário e filtro na lista (uma migração) | RF-LAN-09 | M2-04, M2-05 | A |
| M3-20 | Exportar os lançamentos em CSV, protegido contra fórmula maliciosa (célula começando com `=`, `+`, `-`, `@`) | RF-LAN-12, RNF-SEG-24 | M2-04 | A |
| M3-21 | ⏬ Anexar foto ou PDF do comprovante: armazenamento privado, link de até 5 minutos, nome trocado por UUID e sem dados de localização (uma migração). Precisa decidir onde guardar os arquivos | RF-LAN-08, RNF-SEG-23, 25 | M2-04 | A |
| M3-22 | ⏬ Dividir um lançamento em várias categorias, na API e na tela: o banco já guarda a divisão, mas hoje a API recebe e devolve um único `categoryId`. Trocar o contrato para uma lista de categorias com valor e recusar quando a soma não bate com o total do lançamento | RF-LAN-10 | M2-05 | A |
| M3-23 | Motor: relatórios do mês — gastos por categoria, entradas e saídas dos últimos 12 meses, comparação com a média dos meses anteriores e maiores gastos | RF-REL-01..04 | M1-06 | B |
| M3-24 | Relatórios na API, com filtro por período, conta, cartão, categoria e tag | RF-REL-01..04, 06 | M3-23, M3-19, M2-09 | B |
| M3-25 | Tela de relatórios: gráficos e filtros | RF-REL-01..04, 06 | M3-24 | B |
| M3-26 | Buscar lançamentos por texto ou por valor (filtro novo na rota de lançamentos e campo de busca na lista) | RF-BUS-01 | M2-04, M2-05 | B |
| M3-27 | Assinaturas: marcar uma recorrência como assinatura e ver a lista com o total por mês e por ano (API e tela; o campo já existe) | RF-ASS-01 | M2-07 | B |
| M3-28 | ⏬ Detectar possíveis assinaturas nos lançamentos importados e perguntar se são | RF-ASS-02 | M3-27, M3-16 | B |
| M3-29 | Patrimônio: cadastrar investimentos e bens com valor e ver o que tem menos o que deve numa tela só (os tipos de conta já existem) | RF-PAT-01, 02 | M2-03, M2-10, M3-12 | B |
| M3-30 | ⏬ Fechamento do mês: no dia 1, resumo de quanto entrou, saiu, sobrou e onde mais gastou, pelo agendador | RF-REL-05 | M3-23, M2-07 | B |
| M3-31 | ⏬ Tela para organizar tags e regras de categoria: renomear e apagar. A API já existe (M3-17 e M3-19) | RF-LAN-09, 11 | M3-17, M3-19 | A |

Divisão do REQUISITOS.md: A em importação (e no que mexe na tabela de lançamentos: tags, exportar, anexos, divisão), B em relatórios, busca, assinaturas e patrimônio. A importação cria lançamentos só pelo serviço de lançamentos, como o cartão. A busca (M3-26) acrescenta um filtro na rota de lançamentos, que é de A: combinar no PR. O relatório filtra por tag, então o M3-24 espera o M3-19. O M3-21 precisa de uma decisão antes (onde guardar os arquivos, com custo e LGPD); até lá, fica no fim da fila. As migrações do M3-16, M3-17, M3-19 e M3-21 vão em PRs separados (uma por PR).

## M4 Planejar compra

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M4-01 | Motor: comparar os 3 caminhos para o mesmo bem — juntar e comprar à vista, consórcio (sem e com lance) e financiamento (Price e SAC, com o custo efetivo total: seguros, tarifas e IOF que ficaram fora do M1-07) — com parcela, prazo, custo total e quanto a mais paga sobre o valor do bem, ordenados pelo menor custo total (a comissão nunca entra na ordem) | RF-CMP-01, 02, 04 | M1-07, M1-08, M1-09, M1-10 | A |
| M4-02 | Motor: quanto sobra por mês para a meta (média dos últimos 3 meses do retrato do mês + recorrentes) e se a parcela de cada caminho cabe nessa sobra | RF-CMP-03 | M1-06, M4-01 | A |
| M4-03 | Comparador na API: compara a meta da pessoa com a sobra calculada dos dados reais e as taxas de cada parceiro; devolve as premissas usadas (taxa de administração, juros, rendimento, data) e aceita trocar entrada, prazo e lance na mesma chamada; mostra a comissão do Rumo em cada opção de parceiro; evento de uso "plano gerado" | RF-CMP-03, 05, 06, 07 | M4-01, M4-02, M4-09, M4-11 | A |
| M4-04 | Salvar o plano escolhido com as premissas e a versão do motor que calculou; trocar de plano guarda o anterior, para medir quem muda de caminho (uma migração) | RF-CMP-08 | M4-03 | A |
| M4-05 | Tela do comparador na aba Planejar: os 3 caminhos lado a lado, "cabe" ou "não cabe", premissas à vista, mudar e recalcular na hora, comissão por parceiro, aviso de que é simulação e não oferta de crédito, escolher o plano | RF-CMP-01..09 | M4-03, M4-04, M4-10 | A |
| M4-06 | Mapa de dados em `docs/`: o que coleta, para quê, base legal, onde fica, quem recebe e por quanto tempo; consentimento só para o que depende dele (parceiros, WhatsApp), separado, não pré-marcado e revogável | RNF-SEG-31 | M4-12 | A (B revisa) |
| M4-07 | Teste de ponta a ponta (Playwright): diagnóstico → meta → comparador → parceiro | RNF-QUA-04 | M0-13, M2-13, M2-14, M4-05, M4-13 | A |
| M4-08 | Motor: progresso da meta — quanto já juntou, quanto falta, data prevista no ritmo dos aportes e aviso quando esse ritmo passa do prazo desejado | RF-MET-02, 04 | M0-03 | A |
| M4-09 | Meta na API: uma meta principal (carro, moto ou imóvel, valor e prazo desejado), aportes e progresso (uma migração: meta e aporte) | RF-MET-01..03 | M4-08, M2-01 | A |
| M4-10 | Tela da meta, primeira tela da aba Planejar: criar a meta, ver o progresso, registrar aporte e o aviso de ritmo | RF-MET-01..04 | M4-09 | B |
| M4-11 | Parceiros no banco: tipo (consórcio ou financiamento), taxas e comissão, carregados por script e sem tela (uma migração) | RF-PAR-04 | M2-01 | A |
| M4-12 | Encaminhamento na API: consentimento por parceiro e por item (vão só nome, contato e valor da meta; renda e dívidas só se a pessoa marcar), cada envio registrado, status do lead (enviado, em conversa, contratado, desistiu; até a tela de administração do M7, a dupla muda o status por script), "quem recebeu meus dados" e revogar (uma migração: consentimento de parceiro e lead) | RF-PAR-02, 03, RNF-SEG-33 | M4-04, M4-11, D-17 | B |
| M4-13 | Tela do encaminhamento: botão "quero falar com um parceiro" no plano escolhido (consórcio ou financiamento), tela que diz quais dados vão e pede o aceite, status do pedido e a lista de quem recebeu os dados, com revogar | RF-PAR-01..03, RNF-SEG-33 | M4-12, M4-05 | B |
| M4-14 | Relatório de impacto (RIPD) e lista de operadores (hospedagem, banco, IA, e-mail, Meta, monitoramento) com contrato de dados; começa no M4 e fecha antes do beta | RNF-SEG-32 | M4-06, advogado (RNF-REG-01) | Os dois |

Divisão do REQUISITOS.md: A no comparador, na meta e no catálogo de parceiros na API; B na tela da meta e no encaminhamento (troca de 18/12/2026, ver "Ordem do que falta"). O comparador (M4-03) lê a meta (M4-09) e os parceiros (M4-11) sem mexer nas tabelas deles; o plano salvo (M4-04) é de A, e o encaminhamento (M4-12) só aponta para ele. O consentimento de parceiro fica numa tabela da área de parceiros, sem mexer na `consents` do login. Antes de começar: a **D-07** (comissão) dá os valores reais do M4-11 (até lá, valores de teste só na homologação) e a **D-17** (CPF) decide o que o M4-12 pede. O lead chega ao parceiro **por e-mail**, pelo serviço da D-14 e sem o CPF (decisão de Yure em 18/12/2026; o ok de Oman vem na revisão do PR do M4-12). O consórcio do motor (M1-09/10, #79) precisa estar na `main` antes do M4-01. Por enquanto o aporte da meta fica separado dos lançamentos; se ele virar uma transferência no controle, decidir no M4-09 para não contar duas vezes. Eventos de uso da seção 8 ("valor do plano", "volta" e "conversão"): meta criada (M4-09), plano gerado e troca de caminho (M4-03, M4-04), volta à aba Planejar (M4-10) e encaminhamento e contrato (M4-12). A tela de parceiros e a de encaminhamentos para a dupla ficam no M7 (RF-ADM-03, 04). As migrações do M4-04, M4-09, M4-11 e M4-12 vão em PRs separados (uma por PR).

O [planejamento de Oman para M4 a M7](PLANEJAMENTO-OMAN-M4-M7.md) detalha entregas, dependências e critérios de aceite.

## M5 Assistente

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M5-01 | Fechar a **D-18**: provedor de IA e de transcrição (sem uso dos dados para treino, retenção mínima, custo por conversa, onde os dados ficam) e a lista do que pode e do que não pode ir para a IA, numa linha do `docs/DECISOES.md` | RNF-SEG-26, 27 | — | Os dois |
| M5-02 | Cliente da IA na API atrás de uma interface própria (trocar de provedor não mexe no resto): antes de enviar, tira nome, e-mail, telefone, CPF e número de conta; chave só no cofre da hospedagem, com teto de gasto; nos testes e no CI, um provedor falso (nunca chama a IA de verdade) | RNF-SEG-26, 27 | M5-01 | A |
| M5-03 | Ferramentas de leitura da IA: funções que a IA pode chamar e que devolvem números já calculados pelo motor (retrato do mês, saldos, orçamento, fluxo de caixa, dívidas, plano escolhido), sempre do espaço da sessão; a IA nunca recebe o extrato cru nem faz conta | RF-IA-01, 03 | M5-02, M3-06, M4-04 | A |
| M5-04 | Conversa na API: guardar conversas e mensagens e apagar a conversa; instruções fixas (diz que é uma IA, explica só com os números das ferramentas, recusa recomendar investimento específico e explica por quê, trata texto de extrato e de comprovante como dado e nunca como ordem); limite de mensagens por pessoa (a parte de IA da RNF-SEG-42); teste de outro usuário (uma migração: conversa e mensagem) | RF-IA-01, 03, 04, RNF-SEG-28 | M5-03 | A |
| M5-05 | Roteiro de avaliação do assistente: perguntas fixas (contas, plano, pedido de investimento, número que a IA não tem, ordem escondida no texto de um comprovante) rodadas à mão contra o provedor real antes de liberar, com o resultado no PR; os casos de segurança também viram teste com o provedor falso | RF-IA-03, 04, RNF-SEG-28 | M5-04 | A |
| M5-06 | Tela do assistente, na aba Assistente: conversa, aviso de que é uma IA, cada número mostra de onde veio, estado de "assistente fora do ar", apagar a conversa, tudo usável por teclado e leitor de tela | RF-IA-01, 03, 04, RNF-SEG-27 | M5-04 | A |
| M5-07 | Gasto por mensagem na API: ferramenta "propor lançamento" (valor, data, conta e categoria, sem gravar), registrada na lista de ferramentas do assistente só acrescentando; a rota de confirmar recebe os campos que a pessoa conferiu e cria o lançamento pelo `EntriesService`, com `Idempotency-Key` (repetir não duplica); teste de outro usuário | RF-IA-02, RNF-SEG-28 | M5-04, M2-04 | B |
| M5-08 | Cartão de confirmação do gasto na conversa: valor, conta e categoria editáveis, confirmar ou descartar; componente na pasta de B que a tela do assistente (M5-06) mostra | RF-IA-02, RNF-SEG-28 | M5-07, M5-06 | B |
| M5-09 | 🟡 Webhook do WhatsApp: confere a assinatura `X-Hub-Signature-256` antes de qualquer coisa (sem assinatura válida, nada é processado), guarda a mensagem recebida sem repetir (pelo id da Meta) e processa pelo agendador (uma migração: mensagem recebida) | RF-IA-06, RNF-SEG-29 | D-04, verificação da empresa na Meta | B |
| M5-10 | 🟡 Ligar o número de WhatsApp à conta: código mandado pelo WhatsApp e confirmado no app; desligar a qualquer hora; número que não está ligado só recebe o convite para o app (uma migração: número ligado) | RNF-SEG-30 | M5-09 | B |
| M5-11 | 🟡 Conversa e gasto pelo WhatsApp, pela mesma API: o texto vai para a conversa (M5-04) e o gasto proposto (M5-07) é confirmado por botão na própria conversa | RF-IA-06 | M5-10, M5-07 | B |
| M5-12 | 🟡 Diagnóstico pelo WhatsApp: as perguntas do diagnóstico (M2-13) uma por mensagem, retomando de onde parou, gravadas pelo `POST /v1/diagnosis` | RF-IA-06 | M5-11, M2-14 | B |
| M5-13 | 🟡 Áudio vira texto: baixar o áudio da Meta, recusar acima do limite de tamanho e de duração, transcrever no serviço da D-18, apagar o áudio logo depois e seguir pelo caminho do texto (M5-11) | RF-IA-07, RNF-SEG-30 | M5-11, M5-01 | B |
| M5-14 | Provedor de IA (e a Meta, se o WhatsApp entrar) como operadores no mapa de dados (M4-06), na lista do RIPD (M4-14) e na política de privacidade | RNF-SEG-27 | M5-01, M4-06 | Os dois |

Divisão do REQUISITOS.md: A na IA no app, B no WhatsApp, cada um de ponta a ponta. Para B não ficar sem tarefa se o WhatsApp sair do MVP, o gasto por mensagem (M5-07 e M5-08) é de B: é o que o WhatsApp mais usa, e o app ganha a mesma coisa. B só acrescenta a ferramenta na lista do assistente (como as tarefas do agendador) e o cartão de confirmação fica na pasta de B, sem mexer na conversa de A. Antes de começar: a **D-18** (M5-01) decide o provedor de IA e de transcrição e o que pode ir para a IA; a **D-04** decide se o WhatsApp entra, e as tarefas 🟡 (M5-09 a M5-13) só começam com ela fechada e a verificação da empresa na Meta pronta. O lembrete pelo WhatsApp fica no M6 (RF-LEM-02, 03), que usa o canal do M5-10. Nenhuma métrica da seção 8 mede o assistente; o gasto confirmado por mensagem conta como lançamento à mão (a pessoa conferiu e confirmou), com a origem `assistant` no evento, para dar para separar depois. As migrações do M5-04, M5-09 e M5-10 vão em PRs separados (uma por PR).

## M6 Educação, lembretes, índice e Premium

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M6-01 | Fechar a **D-19**: preço do Premium que o botão mostra e o que ele promete (só para medir o interesse, sem cobrança), numa linha do `docs/DECISOES.md` | RF-PRE-01 | — | Os dois |
| M6-02 | Texto das 5 lições (juros, consórcio, lance, financiamento e entrada), curtas e em linguagem simples, com exemplos que dão os mesmos números do motor (M1-07 a M1-10); revisado pelos dois antes de gravar o áudio; o texto fica no arquivo de textos e serve também de transcrição do áudio | RF-EDU-01, RNF-ACE-07 | M1-07..M1-10 | Os dois |
| M6-03 | Tela das lições: lista com o que já foi concluído e a lição em texto com o áudio ao lado (só toca quando a pessoa aperta, com pausa e velocidade; arquivos de áudio servidos pela web), usável por teclado e leitor de tela; tela nova na lista do axe | RF-EDU-01, RNF-ACE-01, 04 | M6-02, M6-04 | B |
| M6-04 | Lição concluída na API: marcar e desmarcar, a conclusão vale em outro aparelho, evento de uso `lesson_completed`; teste de outro usuário (uma migração: lição concluída) | RF-EDU-03 | M2-01 | A |
| M6-05 | Preferências de lembrete na API e na tela (aba Mais): para cada lembrete (conta a vencer do M3-14 e aporte da meta), ligado ou desligado, canal e horário; desligado nunca liga sozinho; começa só com e-mail, e o WhatsApp aparece só quando o M5-10 estiver pronto; o M3-14 passa a ler daqui; teste de outro usuário (uma migração: preferência de lembrete) | RF-LEM-03 | M3-14 | B |
| M6-06 | Lembrete de aporte pelo agendador: no horário e no canal das preferências, para a meta com aporte pendente no mês (M4-09); usa o envio do M3-14 e o registro dele para não mandar duas vezes; o e-mail não leva valores, só o convite para abrir o app; falha de envio fica registrada e aparece nas preferências | RF-LEM-02, 03 | M6-05, M4-09, M3-14 | A |
| M6-07 | 🟡 Lembretes pelo WhatsApp: os dois lembretes pelo canal do M5-10, com o modelo de mensagem aprovado na Meta | RF-LEM-02, 03, RF-IA-06 | M6-06, M5-10, D-04 | B |
| M6-08 | Motor: Índice Rumo, nota de 0 a 100 com os fatores de organização (lançou nas últimas semanas, ficou dentro do orçamento, pagou as contas em dia, saldo previsto não fica negativo) e o progresso da meta (M4-08); cada fator com peso, valor e "como melhorar"; sem dados suficientes, um estado próprio em vez de nota; pesos e regras numa linha do `docs/DECISOES.md` no mesmo PR | RF-IND-01 | M1-06, M3-01, M3-05, M4-08 | A |
| M6-09 | Índice na API: `GET /v1/index` com os dados reais e o período usado, sem guardar a nota; teste de outro usuário | RF-IND-01 | M6-08, M3-02, M3-06, M4-09 | A |
| M6-10 | Tela do Índice: a nota, cada fator com a explicação e a ação para melhorar, o período, e o estado "ainda não dá para calcular"; aparece no Início (M3-13) e tem a tela própria; tela nova na lista do axe | RF-IND-01 | M6-09, M3-13 | B |
| M6-11 | Botão "Quero o Premium" com o preço da D-19: registra a intenção (evento de uso `premium_interest`, contado uma vez por pessoa no mês) e agradece; sem pedir cartão, sem checkout e sem cobrança | RF-PRE-01 | M6-01 | B |

Divisão do REQUISITOS.md ("um item para cada"), com os donos que o Oman propôs no [planejamento do M4 ao M7](PLANEJAMENTO-OMAN-M4-M7.md), com um ajuste combinado entre os dois: B na tela das lições, nas preferências, nas telas do Índice e no Premium; A na lição concluída na API (M6-04), no envio do lembrete de aporte e no cálculo do Índice. A tela das lições (M6-03) só lê e marca pela rota do M6-04. O lembrete de aporte (M6-06) só lê as preferências (M6-05) e chama o envio do M3-14, sem mexer na tabela deles. A tela do Índice (M6-10) só lê a rota do M6-09. Antes de começar: a **D-19** (M6-01) dá o preço do Premium; a **D-14** (serviço de e-mail) precisa estar fechada para os lembretes, como no M3-14; e a **D-04** decide se o M6-07 entra. Os números das lições vêm do motor e não de conta à mão, para a lição e o comparador nunca discordarem. O Índice não é nota de crédito nem vai para parceiro: aparece só para a própria pessoa. Eventos de uso da seção 8: clique no Premium (M6-11) e lição concluída (M6-04). As migrações do M6-04 e do M6-05 vão em PRs separados (uma por PR).

## M7 Beta

| ID | Tarefa | Requisitos | Depende de | Dono |
|---|---|---|---|---|
| M7-01 | Fechar a **D-20**: tabela de retenção (prazo de cada dado: códigos, sessões, áudios, conversas da IA, contas inativas, logs e auditoria), o segundo fator do painel (app autenticador ou passkey) e quem é o encarregado de dados (DPO) com o contato publicado, numa linha do `docs/DECISOES.md` | RNF-SEG-08, 10, 34, 40 | — | Os dois |
| M7-02 | Papel de admin na API: papel guardado no servidor (nunca no token vindo do cliente), login separado só para admin, segundo fator obrigatório, sessão curta, dados mascarados por padrão; toda rota `/v1/admin` nega quem não é admin (teste de pessoa comum e de admin sem segundo fator) (uma migração: papel e segundo fator) | RF-ADM-01, RNF-SEG-10, 40 | M7-01, M0-07 | A |
| M7-03 | Log de auditoria separado e só de acréscimo, guardado por no mínimo 6 meses: login, falha, troca de contato, exportação, exclusão, consentimento, envio a parceiro e acesso de admin (quem viu o quê); um serviço só que cada área chama (uma migração: auditoria) | RNF-SEG-10, 38 | M7-02 | A |
| M7-04 | Tela do painel: login de admin com o segundo fator, menu do painel e dados mascarados com "mostrar" que grava na auditoria; fora do menu de 5 abas, com layout próprio; telas novas na lista do axe | RF-ADM-01, RNF-SEG-40 | M7-02, M7-03 | B |
| M7-05 | Métricas das hipóteses na API: agregados da seção 8 (diagnóstico concluído, mudança de caminho, uso na semana 4, encaminhamentos, cliques no Premium) a partir dos eventos de uso, sem dado pessoal; teste de pessoa comum | RF-ADM-02, RNF-OPE-05 | M7-02, M4-12, M6-11 | A |
| M7-06 | Tela de métricas: cada métrica com a meta da D-16, o período e o número, em tabela e gráfico com alternativa em texto | RF-ADM-02 | M7-04, M7-05 | B |
| M7-07 | Encaminhamentos e parceiros no painel: rotas de admin para listar e mudar o estado dos encaminhamentos e cadastrar parceiros, taxas e comissões com vigência (usa as tabelas do M4-11 e M4-12, sem tabela nova), cada mudança na auditoria; teste de pessoa comum | RF-ADM-03, 04 | M7-02, M7-03, M4-11, M4-12 | A |
| M7-08 | Telas de encaminhamentos e parceiros: lista com filtro por estado, mudar o estado, cadastro de parceiro com taxas e comissões e a vigência; erro não perde o que foi digitado | RF-ADM-03, 04 | M7-04, M7-07 | B |
| M7-09 | ⏬ Amostra de conversas da IA no painel: amostra aleatória com nome, e-mail, telefone, valores e números de conta trocados por marcadores antes de sair da API; cada acesso na auditoria (API e tela) | RF-ADM-05 | M7-03, M5-04 | A |
| M7-10 | Limpeza automática pelo agendador, com os prazos da D-20: códigos, sessões vencidas, áudios, conversas da IA e contas inativas (com aviso antes); tarefa que aguenta rodar duas vezes; teste de cada prazo | RNF-SEG-34 | M7-01, M2-07 | A |
| M7-11 | Exportar e apagar a conta de ponta a ponta: exportação em JSON ou CSV só depois de confirmar a identidade de novo; apagar a conta apaga banco, arquivos e cópias na IA e avisa os parceiros; confere que cada tabela de cada área está registrada (combinado do M0) | RNF-SEG-07, 35, 36 | M7-03, M0-07 | A |
| M7-12 | Telas de direitos do titular (aba Mais): pedir exportação, correção, revogação e exclusão, com a nova confirmação de identidade, o estado de cada pedido e o prazo de 15 dias; "quem recebeu meus dados" (M4-13) linkado daqui | RNF-SEG-36, 07 | M7-11 | B |
| M7-13 | Criptografia na aplicação (AES-256-GCM, chave no cofre, com rotação) do texto livre sensível, conversas da IA, e-mail e telefone; script de rotação da chave; backup diário com teste de restauração documentado | RNF-SEG-02, 12 | M0-06 | A |
| M7-14 | Custo por usuário de IA e WhatsApp, com limite diário por usuário e teto de gasto nas chaves; conferir filtro dos logs e do monitoramento (sem corpo, cookie, token, e-mail e telefone) e os limites das rotas caras (login, código, IA, upload, exportação) | RNF-OPE-04, RNF-SEG-39, 41, 42 | M5-02 | A |
| M7-15 | Termos de uso e política de privacidade publicados na web (18 anos ou mais, operadores do mapa de dados, provedor de IA, contato do DPO), aceite com a versão do texto registrado no cadastro; páginas abertas sem login e na lista do axe | RNF-REG-04, RNF-SEG-03, 08, 37 | M7-01, M4-14, M5-14 | B |
| M7-16 | Plano de incidente em `docs/` (responsável, como conter, prazo para avisar a ANPD e as pessoas) e um ensaio antes do beta, com o que deu errado anotado | RNF-SEG-09, 43 | M7-03 | Os dois |
| M7-17 | Liberação do beta: revisão do advogado nos textos do comparador, no contrato com parceiros e na comissão; confirmar que só há parceiros autorizados; conferir que nenhum texto promete rendimento ou recomenda investimento; homologação só com dados fictícios; lista de verificação com responsável e evidência de cada item | RNF-REG-01, 02, 03, RNF-SEG-37 | todas do M7 | Os dois |
| M7-18 | Medir antes do beta: primeira tela em até 2,5 s num celular comum em 4G, 95% das respostas da API em até 500 ms, aviso quando o app cai; corrigir o que passar | RNF-DES-01, 03, 04 | M0-12 | B |
| M7-19 | ⏬ Telas principais abrindo sem internet, só para leitura (PWA). Nada financeiro fica no aparelho depois de sair da conta | RNF-DES-02 | M2-17, M3-13 | B |

Divisão do REQUISITOS.md ("os dois"), com os donos do [planejamento do M4 ao M7](PLANEJAMENTO-OMAN-M4-M7.md): A na segurança do painel na API, na auditoria, nos agregados, nas rotas de admin, na limpeza, na exportação e exclusão, na criptografia, no custo e na amostra de conversas; B nas telas do painel, nas telas de direitos e nos termos publicados. As telas do painel (M7-04, 06, 08) só leem as rotas `/v1/admin` de A. A amostra de conversas (M7-09) é de A de ponta a ponta, mas só chama o serviço de auditoria do M7-03, sem mexer na tabela. Antes de começar: a **D-20** (M7-01) dá os prazos de retenção, o segundo fator do painel e o DPO. O painel fica fora do menu de 5 abas e nunca aparece para pessoa comum. O que depende de terceiros (advogado, parceiros autorizados, DPO) começa já, como diz a seção 9 do REQUISITOS, e só é conferido no M7-17. As migrações do M7-02 e do M7-03 vão em PRs separados (uma por PR).

## Ordem do que falta (ondas)

Feita em 18/12/2026 para os dois andarem ao mesmo tempo. Dentro da onda, cada um segue a sua coluna de cima para baixo. Quem acabar a sua pode ir para a onda seguinte, se as dependências já estiverem na `main`.

| Onda | Yure (A) | Oman (B) | Os dois |
|---|---|---|---|
| 1 | M4-08, M4-11, M2-18, M2-20, M7-13 | M2-17, M3-23, M3-26, M3-27, M2-19 | DEC-05, DEC-06, DEC-07, DEC-08, M5-01, M6-01, M7-01, M6-02 |
| 2 | M4-09, M4-03, M4-04, M2-21, M6-08 | M3-24, M3-25, M4-10, M3-29, M6-05, M6-11 | — |
| 3 | M4-05, M6-09, M6-06, M5-02, M5-03 | M4-12, M4-13, M6-03, M6-10, M3-30 | — |
| 4 | M5-04, M5-05, M5-06, M4-07, M7-02, M7-03 | M5-07, M5-08, M3-28, M7-04 | M4-14, M5-14 |
| 5 | M7-05, M7-07, M7-10, M7-11, M7-14, M3-21, M3-31, M7-09 | M7-06, M7-08, M7-12, M7-15, M7-18, M7-19 | M7-16, M7-17 |

- **Troca de dono (18/12/2026):** M4-08, M4-09 e M4-11 passam de B para A. São motor e API, e travavam o comparador (M4-03 a M4-05). Oman fica com a tela da meta (M4-10) e com tudo do M3b que era de B.
- **Para a tela não esperar a API:** quem faz a API publica o formato da resposta no começo do PR, e a tela começa com dados de exemplo.
- **WhatsApp (M5-09 a M5-13 e M6-07):** entra no MVP (D-04, 2026-12-22). O M5-09 e o M5-10 já podem começar com dados de teste; o uso de verdade espera a verificação da empresa na Meta.
- **IA por último (18/12/2026):** a D-18 (M5-01) sai da onda 1 e fica para o fim, com o resto do MVP pronto. M5-02 a M5-08, M5-14, M7-09 e M7-14 vão junto, mesmo que a tabela mostre antes.
- **As decisões da onda 1 são o que mais trava:** a D-20 segura o painel, a D-07 e a D-17 seguram os parceiros.

## Onde os dois podem se atropelar

| Ponto | Como evitar |
|---|---|
| Banco e migrações | Schema dividido por área; no máximo uma migração por PR; se a `main` ganhou migração nova, gerar a sua de novo, nunca editar a do outro |
| `package.json` e lockfile | Dependência nova só em PR pequeno e avisado; lockfile em conflito: fica o da `main` e reinstala |
| `packages/tipos` | Um arquivo por área; mudar contrato existente exige aviso em destaque no PR |
| `app.module.ts`, menu, layout, rotas | Só acrescentar no fim, nunca reorganizar; a estrutura da web tem um dono (B) |
| Lançamentos × cartão | A é dono da tabela e do serviço de lançamentos; B só chama o serviço |
| Diagnóstico × controle | B monta o fluxo (M2-13); A converte em dados reais (M2-14) |
| Assistente × gasto por mensagem | A é dono da conversa e da lista de ferramentas; B só acrescenta a ferramenta de propor lançamento (M5-07) e o cartão de confirmação (M5-08) |
| Lembretes × preferências | B é dono das preferências (M6-05) e do envio do M3-14; o lembrete de aporte de A (M6-06) só lê as preferências e chama o envio |
| Painel × áreas | A é dono do papel de admin e da auditoria; B só monta as telas do painel e chama o serviço de auditoria, sem tabela nova |
| Lint e formatação | Fechados no M0-01; o formatador roda só nos arquivos alterados |
| M0 na raiz do repositório | O M0-01 é de uma pessoa só; a outra trabalha fora do repositório até ele entrar |

Até o M0-02 entrar, o CI não roda testes de verdade: a regra "só sobe se passar" ainda não protege nada.
