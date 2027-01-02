# Mapa de dados do Rumo

O que o Rumo coleta, para quê, com que base legal, onde fica, quem recebe e por quanto tempo (RNF-SEG-31, tarefa M4-06).

> **Rascunho técnico, não é parecer jurídico.** As bases legais abaixo são a proposta da dupla e precisam da revisão do advogado (RNF-REG-01) antes do beta. O relatório de impacto (RIPD) e a lista de operadores com contrato ficam no M4-14.

**Como manter:** toda tabela nova, campo pessoal novo, fornecedor novo ou evento de uso novo ganha uma linha aqui **no mesmo PR**, junto com o registro na exportação e na exclusão (RNF-SEG-07). Retrato do código em 16/12/2026 (`main`). Itens marcados com ⏳ ainda não existem no código.

## 1. Quem é quem

- **Controlador:** Rumo (Yure e Oman). Encarregado de dados (RNF-SEG-08): ⏳ a nomear durante o M4.
- **Titular:** a pessoa que usa o app, com 18 anos ou mais (RNF-SEG-37).
- **Operadores:** os fornecedores da seção 4.

## 2. Bases legais usadas (LGPD, art. 7º)

| Sigla | Base legal | Quando usamos |
|---|---|---|
| **Contrato** | Execução de contrato com o titular (inciso V) | Tudo o que é preciso para o app funcionar: conta, login, controle financeiro, planejamento |
| **Obrigação** | Cumprimento de obrigação legal (inciso II) | Prova dos aceites (termos, privacidade, maioridade) e registros exigidos por lei |
| **Interesse** | Legítimo interesse (inciso IX) | Segurança (limites de tentativas, aviso de aparelho novo, histórico de mudanças) e métricas de uso sem identificar a pessoa |
| **Consentimento** | Consentimento (inciso I), separado, não pré-marcado e revogável | Só o que depende dele: envio ao parceiro (M4-12) e WhatsApp (D-04) |

Dado financeiro não é "dado sensível" na definição da LGPD (art. 5º, II), mas é tratado como confidencial: só a própria pessoa vê, e só a API fala com o banco (D-13).

## 3. O que coletamos

### 3.1 Conta e login

| Dado | Tabela | Para quê | Base | Como fica guardado | Por quanto tempo |
|---|---|---|---|---|---|
| E-mail | `users` | Identificar a conta e mandar o código de login | Contrato | Cifrado (AES-256-GCM) + índice cego (HMAC) para buscar | Enquanto a conta existir |
| CPF | `users` | Manter uma conta por pessoa; encaminhar a um parceiro só com autorização (⏳ M4-12) | Contrato (cadastro) / Consentimento (parceiro); ⏳ confirmar com o advogado | Cifrado (AES-256-GCM) + índice cego (HMAC com `BLIND_INDEX_KEY`) para ter uma conta por CPF. Na tela, só mascarado; nunca em log, evento de uso ou IA. Vai na exportação e sai na exclusão da conta | Enquanto a conta existir |
| Nome e cidade (opcionais) | `users` | Mostrar e editar o perfil (RF-CON-09) | Contrato | Texto, até 80 letras cada; protegidos pelo acesso (a RNF-SEG-02 cifra e-mail, telefone e texto livre). A exportação e a exclusão da conta, quando existirem, precisam incluir os dois | Enquanto a conta existir, ou até a pessoa apagar |
| Aceites (termos, privacidade, maioridade) | `consents` | Provar o aceite e a versão do texto (RNF-SEG-06) | Obrigação | Data, tipo e versão do documento; revogar marca a data e não apaga | Enquanto a conta existir; ⏳ prazo depois da exclusão a definir com o advogado |
| Código de login | `login_codes` | Entrar sem senha | Contrato | Só o hash do código, do e-mail e do IP; 5 tentativas | Vale 10 minutos; ⏳ a linha vencida ainda não é apagada (RNF-SEG-34) |
| IP de quem pede código | `login_codes` | Limitar pedidos por IP (RNF-SEG-17) | Interesse | Só o hash, nunca o IP | Igual ao código |
| Sessão e aparelho | `sessions`, `refresh_tokens` | Manter a pessoa conectada, listar aparelhos, "sair de todos" | Contrato / Interesse | Nome curto do aparelho ("Chrome no Mac"), sem o User-Agent inteiro; tokens só como hash | Sessão de 12 horas, ou de 30 dias com "lembrar este aparelho"; ⏳ a linha encerrada ainda não é apagada |
| Etapa do login em andamento (e-mail, "lembrar este aparelho" e, só em conta nova, o código já conferido) | Só no navegador da pessoa (`sessionStorage`, `rumo.login.v1`) | Voltar ao aceite depois de ler os termos ou recarregar a página, sem pedir outro código | Contrato | Texto claro, só na aba aberta; o CPF nunca entra aqui | Até entrar, trocar de e-mail ou fechar a aba; depois de 10 minutos deixa de valer e é apagada na próxima vez que o login abrir |
| Troca de e-mail | `email_changes` | Trocar o e-mail com confirmação nos dois e-mails (RNF-SEG-19) | Contrato / Interesse | E-mail novo cifrado; códigos só como hash | ⏳ a linha concluída ainda não é apagada |
| Preferências de lembrete | `reminder_preferences` | Mandar cada lembrete só se a pessoa quiser, no canal e a partir da hora que ela escolheu (M6-05, RF-LEM-03) | Contrato | Por lembrete: ligado ou não, canal e hora; nada de conteúdo do lembrete | Enquanto a conta existir; some junto com a conta |
| Falha de envio de lembrete | `reminder_failures` | Mostrar nas preferências que o último lembrete não chegou (M6-06, RF-LEM-03) | Contrato | Só qual lembrete e a hora da falha; nada do erro nem do conteúdo | Some no primeiro envio que der certo ou junto com a conta |
| Papel de admin e segundo fator (só quem cuida do Rumo) | `admins` | Abrir o painel interno só para quem pode (RNF-SEG-10 e 40, M7-02) | Interesse | Segredo do app autenticador cifrado (AES-256-GCM); código de cadastro só como hash | Papel e segredo enquanto for admin: o segredo é apagado ao retirar o papel; a linha some com a conta |
| Sessão do painel | `admin_sessions` | Manter o admin conectado por pouco tempo | Interesse | Só o hash do token, sem aparelho nem IP | Vale 15 minutos sem uso, no máximo 4 horas; ⏳ a linha encerrada ainda não é apagada (RNF-SEG-34) |
| Confirmação de identidade para exportar ou apagar a conta | `identity_confirmations` | Pedir o código de novo antes da exportação e da exclusão, e marcar a exclusão para 24 h depois (RNF-SEG-36, RNF-SEG-19) | Contrato / Obrigação | Só o hash do código, o tipo e as datas; 5 tentativas | Vale 10 minutos; some junto com a conta; ⏳ limpeza das antigas (RNF-SEG-34) |
| Log de auditoria de segurança (login, falha, troca de contato, exportação, consentimento, envio a parceiro, acesso de admin e mudança feita no painel em encaminhamento e parceiro, exclusão da conta) | `security_events` | Saber quem fez o quê na conta e investigar incidente (RNF-SEG-38, RNF-SEG-10) | Interesse / Obrigação | **Só ids, tipo do evento e detalhes sem dado pessoal** (motivo, formato); nada de e-mail, IP ou valor, e `assertSafeDetails` barra. Sem chave para `users`: fica depois da exclusão | No mínimo 6 meses, garantido no banco (só acréscimo); ⏳ limpeza depois disso no M7-10 |

### 3.2 Controle financeiro

Tudo fica no espaço (`spaces`) da pessoa e só aparece para quem é membro dele (RNF-SEG-13, testado em `ownership.test.ts`).

| Dado | Tabela | Para quê | Base | Como fica guardado | Por quanto tempo |
|---|---|---|---|---|---|
| Contas, cartões, investimentos e bens (nome, tipo, limite, fechamento e vencimento; o valor do investimento ou bem é o saldo da conta, M3-29) | `accounts`, `card_settings`, `invoices` | Saldo, fatura, limite disponível e patrimônio | Contrato | Valores em centavos; nome em texto | Enquanto a conta existir |
| Lançamentos (data, valor, descrição, categoria, pago) | `entries`, `movements`, `entry_categories` | Controle do dia a dia, retrato do mês, fluxo de caixa | Contrato | Observações cifradas (`notesCiphertext`); valores em texto claro, protegidos pelo acesso (RNF-SEG-02) | Enquanto a conta existir; apagado vai para a lixeira (RNF-DAD-10) |
| Loja e itens da compra (opcionais, #441) | `stores`, `entry_items` | Mostrar o que foi comprado e onde e, depois, comparar os preços que a própria pessoa anotou (#438) | Contrato | Nome da loja, e nome, quantidade e preço de cada item, em texto, protegidos pelo acesso (RNF-SEG-02); sem CNPJ e sem endereço. Nunca são compartilhados com outra pessoa nem vêm de fora do Rumo | Enquanto a conta existir, ou até a pessoa tirar; os itens vão para a lixeira e voltam com o lançamento |
| Parcelamentos e recorrências | `installment_purchases`, `recurrences` | Gerar parcelas e contas fixas | Contrato | Regra e valores | Enquanto a conta existir |
| Categorias | `categories` | Organizar os gastos | Contrato | Texto | Enquanto a conta existir |
| Orçamento | `budgets`, `budget_limits` | Limite por categoria e alertas | Contrato | Valores em centavos | Enquanto a conta existir |
| Dívidas do diagnóstico | `debts` | Retrato das dívidas (M3-11, M3-12) | Contrato | Tipo, parcela, parcelas restantes, saldo e juros (podem ficar vazios) | Enquanto a conta existir |
| Respostas do diagnóstico em andamento (renda, gastos fixos e dívidas) | Só no navegador da pessoa (`localStorage`, `rumo.diagnosis.answers.v1`) | Continuar o diagnóstico de onde parou (RF-DIA-06) | Contrato | Valores em texto claro, só depois do login, com o id da conta | Até concluir ou sair da conta; sem mexer por 24 horas, deixam de valer e são apagadas na próxima vez que o diagnóstico abrir |
| Histórico de mudanças | `audit_logs` | Saber quem mudou o quê e quando (RNF-DAD-10) | Interesse | Valor antigo e novo | ⏳ prazo a definir (RNF-SEG-34) |
| Proteção contra envio duplicado | `idempotency_keys` | Clique duplo não duplica (RNF-DAD-07) | Contrato | Resposta guardada cifrada (AES-256-GCM), porque repete as observações | 24 horas; apagada quando alguém usa a chave vencida; ⏳ limpeza automática |
| Lembrete de conta já enviado | `bill_reminders` | Não lembrar duas vezes a mesma pessoa da mesma conta (M3-14, M6-05) | Contrato | Só o lançamento, o vencimento lembrado, a pessoa e a hora do envio | Some junto com o lançamento apagado de vez ou com a conta da pessoa; ⏳ sem limpeza automática (RNF-SEG-34) |
| Meta e aportes | `goals`, `goal_contributions` | Progresso da meta e, depois, o comparador (M4-09, M4-03) | Contrato | Tipo do bem, valor, o que já estava guardado e mês desejado; aportes com data e valor, em centavos | Enquanto a conta existir; some junto com o espaço |
| Lembrete de aporte já enviado | `goal_reminders` | Não lembrar duas vezes a mesma pessoa do aporte do mesmo mês (M6-06) | Contrato | Só a meta, o mês lembrado, a pessoa e a hora do envio | Some junto com a meta ou com a conta da pessoa; ⏳ sem limpeza automática (RNF-SEG-34) |
| Aviso de fechamento do mês já enviado | `month_closings` | Não avisar duas vezes do mesmo mês fechado (M3-30) | Contrato | Só o espaço, o mês (`AAAA-MM`) e a hora do envio; o resumo não é guardado, a rota calcula na hora | Some junto com o espaço; ⏳ sem limpeza automática (RNF-SEG-34) |
| Plano escolhido | `plans` | Guardar o caminho escolhido e medir quem muda de caminho (M4-04, RF-CMP-08) | Contrato | Caminho, parceiro, premissas e a opção calculada (parcelas, custo, comissão, sobra do dia), com a versão do motor; o plano trocado fica com a data da troca | Enquanto a meta existir; some junto com ela |
| Extrato importado (M3-16, em PR) | tabela da prévia | Prévia antes de criar os lançamentos | Contrato | **O arquivo não é guardado**, só as linhas lidas | Prévia vence em 24 horas |
| "Não é assinatura" (M3-28) | `subscription_dismissals` | Não perguntar de novo se um gasto importado é assinatura (RF-ASS-02) | Contrato | Só a descrição do gasto sem acento, sem números e sem pontuação (ex.: "pag netflix") e a data da resposta | Enquanto a conta existir; ⏳ ainda não dá para desfazer a resposta pela tela |
| Lição concluída (da pessoa, não do espaço) | `lesson_completions` | Mostrar o progresso nas lições em qualquer aparelho (M6-04) | Contrato | Só qual lição e quando; desmarcar apaga a linha | Enquanto a conta existir |
| Interesse no Premium (da pessoa, não do espaço) | `premium_interests` | Mostrar "obrigado" e contar a escolha uma vez por pessoa no mês (M6-11) | Interesse | Só o mês da escolha e quando, sem qual plano; sem cartão e sem cobrança | Enquanto a conta existir; ⏳ sem limpeza automática (RNF-SEG-34) |
| Conversas com o assistente (da pessoa, não do espaço) | `ai_conversations`, `ai_messages` | Guardar a conversa para a pessoa ler e continuar (M5-04, RF-IA-01) | Contrato | Texto das mensagens cifrado (`content_ciphertext`, AES-256-GCM, preso à pessoa); o resultado das ferramentas não é guardado, só o nome de cada uma que a resposta usou. O gasto que a IA propõe (M5-07) também não: só vira lançamento quando a pessoa confirma. À IA vão só as últimas 20 mensagens, filtradas pelo M5-02. O painel mostra a um admin uma amostra sorteada, com nome, contato, valores e contas trocados por marcadores, e cada acesso vai para a auditoria (M7-09); ⏳ base desse uso (proposta: interesse) e aviso na política a confirmar com o advogado | Até a pessoa apagar a conversa; ⏳ prazo da D-20 (RNF-SEG-34 propõe 90 dias) e limpeza no M7-10 |
| Mensagens do assistente no dia | `ai_message_days` | Limite de 30 mensagens por pessoa por dia (RNF-SEG-42, D-18) | Contrato | Só a pessoa, o dia e quantas; apagar a conversa não apaga a contagem | ⏳ só precisa do dia de hoje; limpeza no M7-10 |
| Aceite para enviar dados a um parceiro | `partner_consents` | Provar o que a pessoa autorizou, para quem e com qual texto (M4-12, RF-PAR-02) | **Consentimento** | Parceiro, itens autorizados, versão do texto e datas; revogar marca a data e não apaga | Enquanto a conta existir; ⏳ prazo depois da exclusão a definir com o advogado |
| Pedido ao parceiro (lead) e o que foi enviado | `partner_leads` | Mandar o pedido, acompanhar o estado e mostrar "quem recebeu meus dados" (M4-12, RF-PAR-03, RNF-SEG-33) | **Consentimento** | Nome, e-mail e valor da meta; renda média e total das dívidas só se a pessoa marcar. Os valores e o e-mail do parceiro ficam cifrados (AES-256-GCM); parceiro, caminho, estado e datas em texto. **Sem CPF** | Enquanto a conta existir, mesmo revogado ou sem a meta |
| Parceiros, taxas e comissão | `partners`, `partner_terms` | Comparador (M4-11) e para onde vai o pedido (M4-12) | — | **Sem dado de pessoa que usa o app**: cadastro interno de empresas, com o e-mail de contato da empresa | Sem prazo; parceiro que sai é arquivado |
| Cópia para abrir sem internet (M7-19) | No aparelho da pessoa: cache `rumo-dados` do navegador (`apps/web/public/sw.js`) | Mostrar as telas já abertas sem internet, só para leitura (RNF-DES-02) | Contrato | Última resposta de cada leitura da API (saldos, lançamentos e o resto que a tela abriu); nunca login, conversa com o assistente, exportação ou arquivo baixado. As páginas guardadas em `rumo-paginas-*` não têm dado da pessoa | Até sair da conta, entrar de novo (pode ser outra pessoa) ou a sessão acabar: nessas horas o cache é apagado |

### 3.3 Métricas de uso

| Dado | Tabela | Para quê | Base | Como fica guardado | Por quanto tempo |
|---|---|---|---|---|---|
| Marcos das métricas (da pessoa, não do espaço) | `activity_marks` | Fazer os eventos `active_week`, `active_month` e `first_*` contarem uma vez por pessoa (M7-05) | Interesse | Só qual marco (`week:4`, `month:2026-12`, `diagnosis`, `plan`, `path_change`) e quando; nenhum valor | `week:N` sai quando a semana N desde o cadastro acaba e `month:AAAA-MM` quando o mês acaba, pelo agendador (RNF-SEG-34); os marcos de uma vez ficam enquanto a conta existir e somem junto com ela |
| Eventos `account_created`, `entry_created` (com a origem: à mão ou proposto pelo assistente), `budget_saved`, `diagnosis_completed`, `lesson_completed` (só qual lição), `goal_created` (só tipo do bem e meses até o prazo), `net_worth_item_created` (só o tipo, investimento ou bem, e se é o primeiro), `plan_generated` (só tipo do bem e quantas opções saíram), `plan_chosen` (só o caminho novo e o anterior), `partner_lead_sent` (só o caminho e se renda e dívidas foram marcadas), `partner_lead_status_changed` (só o estado anterior e o novo), `premium_interest` (só o plano escolhido e o preço, uma vez por pessoa no mês), `active_week` (só a turma e a semana desde o cadastro), `active_month` (só o mês), `first_diagnosis`, `first_plan` e `first_path_change` (só a turma e os dias desde o cadastro) | `usage_events` | Medir as hipóteses da seção 8 do REQUISITOS | Interesse | **Sem ligação com a pessoa** (não há id de usuário) e sem valores; `assertSafeEvent` barra campo pessoal | ⏳ prazo a definir |

### 3.4 O que vem nos próximos marcos (⏳)

| Dado | Tarefa | Base proposta | Observação |
|---|---|---|---|
| Gasto do dia com a IA | M5-02 (Oman), tabela `ai_spend_days` | — | Sem dado pessoal: só o dia e o valor, para o teto de gasto |
| Gasto do dia com a IA por pessoa | M7-14 (Oman), tabela `ai_user_spend_days` | Interesse | Id da pessoa, dia, valor e quantos pedidos, nada da conversa. Serve para o teto de cada pessoa e para medir o custo por usuário (RNF-OPE-04), que sai só somado. Some com a conta; ⏳ prazo de guarda a combinar na limpeza automática (M7-10, #315) |
| Número de WhatsApp e áudio | M5-09/10/13 (Oman) | **Consentimento** | Entra no MVP (D-04, 2026-12-22), ainda por fazer; áudio apagado depois de transcrito (RNF-SEG-30) |
| Comprovante anexado | M3-21 | Contrato | Amazon S3 em São Paulo (`sa-east-1`), em espaço privado e separado do backup (DEC-08, 2026-12-22). Entra na lista de operadores com a M3-21 |

## 4. Quem recebe (operadores)

| Fornecedor | O que recebe | Para quê | Onde | Decisão |
|---|---|---|---|---|
| **Neon** | O banco inteiro | Banco de dados (Postgres) | ⏳ confirmar a região do banco de produção | D-06 |
| **Render** | Tudo o que passa pela API (em memória) e os logs | Hospedar a API | ⏳ confirmar região | D-06, D-13 |
| **Vercel** | Requisições do navegador, que o servidor do Next repassa para a API | Hospedar a web | ⏳ confirmar região | D-06, D-13 |
| **Resend** | E-mail da pessoa e o texto do e-mail (código de login, aviso de aparelho novo, troca de e-mail, lembrete de conta a vencer só com a quantidade de contas, sem descrição nem valor; lembrete de aporte da meta sem valor). Do pedido ao parceiro (M4-12): nome, e-mail e valor da meta da pessoa, e renda e dívidas se ela marcou | Mandar e-mails | ⏳ confirmar região | D-14 |
| **Monitoramento de erros** | Nome do erro, status e pilha, sem corpo da requisição | Saber quando a API quebra | ⏳ serviço a escolher (hoje só um endereço opcional, M0-12) | M0-12 |
| **GitHub** | Código, sem dados de pessoas (homologação e testes usam só dados fictícios, RNF-SEG-37). ⏳ Com o backup ligado, o banco passa pela máquina do Actions só durante a cópia e sai cifrado | Código, CI e cópia diária | — | — |
| ⏳ Armazenamento do backup | Cópia diária do banco inteiro, cifrada antes do envio; ele não tem a chave | Recuperar o banco; as cópias vencem em 30 dias | ⏳ serviço e região a escolher | M7-13 |
| ⏳ **Amazon Bedrock** (AWS), provedor de IA | Só o que a D-18 deixa ir: a mensagem da pessoa já sem nome, e-mail, telefone, CPF e números de conta e cartão (filtro do M5-02), os números que o motor calculou e os nomes de categoria e tipo de conta. Nunca comprovante, extrato, descrição livre, observação nem áudio. Retenção `none`: o provedor não guarda pergunta nem resposta. Hoje não recebe nada (`AI_PROVIDER=off`) | Assistente (M5) | ⚠️ **Fora do Brasil:** us-east-1 (Virgínia, EUA), a mesma região da API no Render. Transferência internacional (LGPD, art. 33) para o advogado conferir | D-18 (#193), aceita por Oman com condições em 21/12/2026: falta Yure conferir no console o modelo, a retenção `none` e o preço |
| ⏳ **Amazon Transcribe** (AWS) | Só o áudio do WhatsApp, apagado depois de virar texto (RNF-SEG-30) | Áudio vira texto (M5-13) | us-east-1 (Virgínia, EUA) | D-18 (#193). O WhatsApp entra no MVP (D-04, 2026-12-22) |
| ⏳ Meta (WhatsApp) | Número, mensagens e áudio | Canal WhatsApp | — | D-04, decidida em 2026-12-22; falta a verificação da empresa na Meta |
| **Parceiros** (⏳ só fictícios até haver contrato) | Só o que a pessoa autorizou, item por item, por e-mail | Encaminhamento | — | M4-12, DEC-07 |

O CPF é pedido no cadastro (D-17, M2-24) e fica no banco, cifrado pela API: a Vercel só repassa o pedido e o Neon guarda o valor cifrado. Nem o Resend, nem o monitoramento de erros, nem o provedor de IA recebem o CPF. Um parceiro só recebe com a autorização da pessoa (M4-12).

## 5. Consentimento: o que depende dele

Só dois casos, cada um separado, não pré-marcado e revogável a qualquer hora (RNF-SEG-31):

1. **Enviar dados a um parceiro** (M4-12): um aceite por parceiro e por item. A pessoa vê quem recebeu e pode revogar. Fica na `partner_consents`, sem mexer na `consents` do login. Revogar impede novos envios, mas **não apaga o e-mail que o parceiro já recebeu**: a tela diz isso, e o que o parceiro precisa fazer com ele depende do contrato (⏳ advogado).
2. **WhatsApp** (D-04): ligar o número só com código confirmado no app; desligar a qualquer hora.

Os aceites de termos, privacidade e maioridade da tabela `consents` **não** são consentimento para tratar dados: são a prova de que a pessoa leu e aceitou os textos.

## 6. Pendências que saem deste mapa

- **Limpeza automática (RNF-SEG-34):** códigos de login, sessões encerradas, trocas de e-mail concluídas, chaves de idempotência vencidas, lembretes de conta e de aporte já enviados, histórico de mudanças e métricas ainda não têm prazo nem tarefa no agendador.
- **Exportar e apagar a conta (RF-CON-07/08, RNF-SEG-35/36):** a API existe (M7-11) e segue o registro `DATA_REGISTRY` (`apps/api/src/privacy/data-registry.ts`), que não compila sem todas as tabelas. As telas ficam em `/direitos` (M7-12). Falta apagar as cópias na IA (quando o M5 existir) e avisar os parceiros que receberam dados (`partner_leads`).
- **Regiões dos fornecedores** da seção 4 e contratos de dados (M4-14).
- **Encarregado de dados** (RNF-SEG-08) e revisão do advogado (RNF-REG-01).
- **IA na política de privacidade (M5-14):** a política só fala da IA quando ela estiver ligada (pedido de Oman na D-18). O texto abaixo entra no `apps/web/src/legal/content.ts` no mesmo PR que ligar o provedor de verdade, com a versão da política trocada. Na seção "Com quem compartilhamos":
  > Se você usar o assistente, sua mensagem vai para a Amazon Web Services (Amazon Bedrock), que roda a inteligência artificial nos Estados Unidos. Antes do envio, tiramos seu nome, e-mail, telefone, CPF e números de conta e de cartão. A AWS não guarda a mensagem nem a resposta e não usa seus dados para treinar a inteligência artificial. Comprovantes, extratos e as descrições dos seus lançamentos nunca vão para ela.

  E em "Que dados guardamos", quando as conversas existirem (M5-04), um item "Conversas com o assistente", com o prazo da D-20.
