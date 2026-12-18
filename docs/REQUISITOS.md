# Requisitos do MVP — Rumo Adulto

Checklist do que o MVP precisa fazer. Cada requisito tem um código (ex.: `RF-CMP-03`) que vai aparecer
nas tarefas do Kanban, nos nomes de branch e nos PRs, para dar para rastrear de onde veio cada coisa.

**Como marcar**
- `[ ]` a fazer · `[x]` feito (entrou na `main` e foi testado).
- Marque o `[x]` **no mesmo PR** que entrega o requisito. O Claude de cada um deve fazer isso no `/dupla subir`.
- 🟡 = depende de uma decisão da seção 6. Não implemente antes de decidir.
- ⏬ = candidato a ficar para depois do MVP, se o prazo apertar (sugestão da revisão ECC). Vocês decidem.
- Requisito novo ou mudado: adicione aqui por PR, com código novo. Nunca reaproveite um código apagado.

Base: *Plano de MVP — Rumo* (out/2026). O protótipo existente é do Rumo Kids, que fica **fora** deste MVP.

---

## 1. Escopo

### 1.1 O que é o MVP
- **Só o Rumo Adulto**, com duas partes:
  1. **Controle financeiro completo (o centro do app):** contas, cartões, lançamentos, categorias, orçamento,
     contas a pagar, fluxo de caixa, relatórios, dívidas e patrimônio.
  2. **Planejar a próxima grande compra** (carro, moto ou imóvel) do jeito mais barato, comparando juntar dinheiro,
     consórcio e financiamento com os números reais que vêm do controle financeiro.
- **Rumo 60+ e Rumo Kids ficam para depois do MVP** (decidido em 2026-12-15). Os requisitos do 60+ que já foram
  pensados estão guardados na seção 7.
- **Preparado para crescer:** as contas ficam no motor e os textos ficam separados das telas, para dar para
  criar o 60+ e o Kids depois usando o mesmo motor, sem refazer nada.

### 1.2 Canais
| Canal | No MVP | Observação |
|---|---|---|
| App web (Next.js, instalável como PWA) | Sim | Controle financeiro, diagnóstico, meta, comparador |
| API (NestJS) | Sim | **Uma só API** para web, WhatsApp e o futuro app React Native |
| Assistente no WhatsApp | 🟡 Sim, no fim do MVP | Depende da verificação da empresa na Meta |
| App React Native | Não (depois) | Usa a mesma API sem mudança |

### 1.3 Fora do MVP
Rumo 60+ · Rumo Kids · Open Finance automático · várias metas · metas compartilhadas · modo Casa ·
simulação de quitação · histórico do patrimônio · ranking com muitos parceiros · vídeos e trilhas completas ·
índice completo com score · monitor de CPF · voz dentro do app · cobrança de assinatura (só teste de interesse).

### 1.4 Regras que valem para tudo
- Toda conta (parcela, custo total, prazo, lance, saldo) é feita **pelo motor de cálculo**. A IA só conversa e explica.
- As opções aparecem ordenadas pelo que é **melhor para a pessoa**, com a comissão visível. Se o melhor for juntar dinheiro, o app diz isso.
- Não prometer rendimento e não recomendar investimento específico.

---

## 2. Arquitetura (resumo)

Repositório único (monorepo) com uma pasta para cada parte, para os dois poderem trabalhar sem se atropelar:

```
apps/
  web/      → Next.js (App Router) — telas do Rumo
  api/      → NestJS — regras, banco, autenticação, WhatsApp, IA
  mobile/   → React Native (depois do MVP)
packages/
  motor/    → motor de cálculo em TypeScript puro (sem framework), com testes
  tipos/    → tipos e contratos compartilhados entre web, api e mobile
```

Dentro de cada parte, **uma pasta por área** (ex.: `apps/api/src/lancamentos/`, `apps/web/app/(app)/lancamentos/`,
`packages/tipos/src/lancamentos.ts`, `packages/motor/src/fatura/`), para cada um mexer só na sua área.

### 2.1 Ferramentas propostas 🟡 (D-12)
Todas funcionam em Mac, Windows e Linux. Conferir as versões atuais na hora de instalar.

| Para quê | Ferramenta | Por quê |
|---|---|---|
| Pacotes e monorepo | **pnpm** (workspaces) + **Turborepo** | Rápido, estável no Windows, ordem de build entre pacotes |
| Versão do Node | **fnm** + `.node-version` | Lê o arquivo de versão no Mac e no Windows |
| Banco (ORM e migrações) | **Prisma**, com o schema dividido em um arquivo por área | Migrações maduras, boa integração com Nest, menos conflito |
| Contratos e validação | **Zod** em `packages/tipos` + `nestjs-zod` | Um schema só valida a API, gera o Swagger e alimenta os formulários da web e do app |
| Compilar pacotes | **tsup** (ESM + CJS) | Evita o problema de módulos entre Nest, Next e React Native |
| Contas com precisão | **decimal.js** dentro do motor | Juros compostos sem erro de arredondamento |
| Datas | **date-fns** + **@date-fns/tz** | Fuso de São Paulo sem surpresa |
| Testes | **Vitest** (motor, web e API) + **fast-check** (motor) + **Supertest** (API) + **Playwright** com **axe** (ponta a ponta e acessibilidade) | Uma ferramenta de teste para tudo; propriedades pegam erro de centavo |
| Qualidade | **ESLint** + **Prettier** + **lefthook** (hooks de git) | Regras iguais para os dois, sem depender de bash |
| Versão do motor | **changesets** | Versão do motor registrada em cada plano (RNF-MOT-06) |

### 2.2 Modelo de dados inicial (proposta da revisão ECC; fechar na tarefa M2-01)
- **Usuario** → Sessao, Consentimento. Os dados pertencem a um **Espaco** (hoje 1 pessoa; prepara o "modo Casa" futuro).
- **Conta** (corrente, poupança, dinheiro, carteira digital, **cartão**, investimento, bem). Conta cartão → **ConfigCartao** (limite, fechamento, vencimento) → **Fatura** (mês, fechamento congelado, vencimento, status).
- **Lancamento** (gasto, entrada, transferência, ajuste, pagamento de fatura; data de competência; status; versão) →
  **Movimento** (conta, valor com sinal, data de caixa, fatura, nº da parcela) · **LinhaCategoria** (divisão) · Tag · Anexo ·
  CompraParcelada · Recorrencia de origem · ItemImportado.
- **Categoria** (gasto ou entrada, subcategoria) · **RegraCategoria** · **Recorrencia** (assinatura é uma recorrência marcada) ·
  **Importacao** → ItemImportado · **Orcamento** (mês) → LimiteCategoria · **Divida** · **Diagnostico** (só o progresso).
- **Meta** → Aporte, **Plano** (premissas, resultado, versão do motor) · **Parceiro** → OfertaParceiro · **Encaminhamento**.
- Outros: Conversa → MensagemIA · MensagemRecebida · ChaveIdempotencia · PreferenciaLembrete · Licao · EventoUso · Admin · RegistroAuditoria.

---

## 3. Requisitos funcionais

### 3.1 Conta e acesso
- [ ] **RF-CON-01** Criar conta com e-mail ou celular, confirmada por código de uso único.
- [ ] **RF-CON-02** Entrar e sair da conta; continuar logado no mesmo aparelho.
- [ ] **RF-CON-03** Recuperar o acesso se perder o código ou trocar de celular.
- [ ] **RF-CON-05** Aceitar termos de uso e política de privacidade, com data e versão do texto registradas.
- [ ] **RF-CON-06** Ver, em linguagem simples, quais dados o app guarda e para quê.
- [ ] **RF-CON-07** Baixar todos os seus dados (LGPD).
- [ ] **RF-CON-08** Apagar a conta e todos os dados (LGPD), com confirmação.
- [x] **RF-CON-09** Editar perfil: nome e cidade.

### 3.2 Diagnóstico
- [x] **RF-DIA-01** Fluxo guiado em etapas, começando pelas perguntas menos sensíveis (objetivo antes de renda e dívidas).
- [ ] **RF-DIA-02** Informar renda do mês (salário, extras).
- [ ] **RF-DIA-03** Informar gastos fixos por categoria.
- [ ] **RF-DIA-04** Informar dívidas: tipo, parcela, parcelas restantes e juros (quando a pessoa souber).
- [x] **RF-DIA-05** Informar o objetivo de compra: carro, moto ou imóvel.
- [ ] **RF-DIA-06** Salvar no meio e continuar depois de onde parou.
- [ ] **RF-DIA-07** Mostrar o "retrato do mês" no final: quanto entra, quanto sai, quanto sobra, quanto deve.
- [ ] **RF-DIA-08** Registrar quanto tempo a pessoa levou para concluir (métrica da hipótese "Confiança").
- [x] **RF-DIA-09** O diagnóstico não guarda dados próprios: renda e gastos fixos viram contas recorrentes, e dívidas viram registros de dívida do controle financeiro.

### 3.3 Controle financeiro — o centro do app

O controle financeiro é a aba principal e a parte mais completa do MVP. O planejamento de compra usa os dados daqui.

**Navegação**
- [ ] **RF-NAV-01** Menu de baixo com 5 abas: **Início · Controle · Planejar · Assistente · Mais**.
- [x] **RF-NAV-02** Botão "+" visível em todas as telas para lançar um gasto, uma entrada ou uma transferência em poucos toques.
- [x] **RF-NAV-03** Início mostra: saldo total, quanto ainda pode gastar no mês, próximas contas, fatura do cartão e um alerta, se houver.

**Contas e carteiras**
- [x] **RF-CTA-01** Cadastrar contas: corrente, poupança, dinheiro vivo e carteira digital, com saldo inicial.
- [x] **RF-CTA-02** Ver o saldo de cada conta e o saldo total.
- [x] **RF-CTA-03** Transferir entre contas próprias (não conta como gasto nem como entrada).
- [x] **RF-CTA-04** Ajustar o saldo quando o app estiver diferente do banco, registrando o ajuste.
- [x] **RF-CTA-05** Arquivar uma conta sem perder o histórico.

**Cartão de crédito**
- [x] **RF-CAR-01** Cadastrar cartão com limite, dia de fechamento e dia de vencimento.
- [x] **RF-CAR-02** Cada compra vai para a fatura certa, de acordo com o dia de fechamento.
- [x] **RF-CAR-03** Compra parcelada lança cada parcela nas faturas dos meses seguintes.
- [x] **RF-CAR-04** Ver a fatura atual, as próximas faturas e o limite disponível.
- [x] **RF-CAR-05** Pagar a fatura (total ou parcial) a partir de uma conta. No pagamento parcial, avisar o custo do rotativo.
- [x] **RF-CAR-06** Registrar estorno ou crédito na fatura.

**Lançamentos**
- [x] **RF-LAN-01** Registrar gasto ou entrada à mão: valor, data, categoria, conta ou cartão e descrição.
- [x] **RF-LAN-02** Editar e apagar lançamentos.
- [x] **RF-LAN-03** Importar extrato enviado pela pessoa: arquivo OFX, ou CSV genérico em que a pessoa indica qual coluna é data, valor e descrição.
- [x] **RF-LAN-04** Sugerir a categoria de cada lançamento importado; a pessoa confirma ou corrige.
- [x] **RF-LAN-05** Evitar lançamento duplicado ao importar o mesmo extrato duas vezes.
- [x] **RF-LAN-06** Contas recorrentes (aluguel, luz, internet) cadastradas uma vez e lançadas todo mês.
- [x] **RF-LAN-07** Status de cada lançamento: pago ou a pagar (recebido ou a receber), com data de vencimento.
- [ ] **RF-LAN-08** ⏬ Anexar foto do comprovante ou da nota.
- [x] **RF-LAN-09** Tags livres, além da categoria (ex.: "viagem praia", "reforma").
- [x] **RF-LAN-10** ⏬ Dividir um lançamento em várias categorias (ex.: compra do mercado com comida e limpeza). O banco já nasce preparado; só a tela pode ficar para depois.
- [x] **RF-LAN-11** ⏬ Criar regra de categoria a partir de uma correção (ex.: "tudo que tiver 'iFood' é Alimentação").
- [ ] **RF-LAN-12** Exportar os lançamentos em CSV ou planilha.

**Categorias**
- [x] **RF-CAT-01** Categorias prontas de gasto (moradia, alimentação, transporte, saúde, educação, lazer, compras, contas, outros) com subcategorias.
- [x] **RF-CAT-02** Criar, renomear e ocultar categorias e subcategorias (⏬ escolher ícone e cor).
- [x] **RF-CAT-03** Categorias de entrada separadas (salário, extra, reembolso, rendimento).

**Contas a pagar e a receber**
- [ ] **RF-CAL-01** Calendário do mês com o que vence e o que vai entrar.
- [ ] **RF-CAL-02** Marcar como pago ou recebido em um toque, com a data.
- [ ] **RF-CAL-03** Destacar contas atrasadas.

**Assinaturas**
- [ ] **RF-ASS-01** Lista das assinaturas (streaming, academia, apps) com o total por mês e por ano.
- [ ] **RF-ASS-02** ⏬ Detectar possíveis assinaturas nos lançamentos importados e perguntar se são.

**Orçamento — "quanto ainda posso gastar?"**
- [x] **RF-ORC-01** Valor livre no mês e por dia.
- [x] **RF-ORC-03** Limite por categoria no mês, com barra de progresso e aviso ao chegar em 80% e em 100%.
- [x] **RF-ORC-04** Copiar o orçamento do mês anterior.
- [x] **RF-ORC-05** Sugerir um orçamento com base na média dos últimos 3 meses (cálculo feito pelo motor).

**Fluxo de caixa — "o dinheiro vai faltar?"**
- [x] **RF-FLX-01** Saldo previsto dia a dia nos próximos 30 dias.
- [x] **RF-FLX-02** Aviso quando o saldo previsto ficar negativo, dizendo em que dia.
- [x] **RF-FLX-04** A previsão inclui contas recorrentes, faturas de cartão e parcelas futuras.
- [x] **RF-FLX-05** ⏬ Simular "e se": um gasto extra ou uma entrada a mais, e ver o efeito no saldo.

**Relatórios**
- [ ] **RF-REL-01** Gastos por categoria no mês, em gráfico.
- [ ] **RF-REL-02** Entradas e saídas mês a mês nos últimos 12 meses.
- [ ] **RF-REL-03** Comparar o mês atual com a média dos meses anteriores, por categoria.
- [ ] **RF-REL-04** Maiores gastos do mês.
- [ ] **RF-REL-05** ⏬ Fechamento do mês: resumo automático no dia 1 (quanto entrou, saiu, sobrou e onde mais gastou).
- [ ] **RF-REL-06** Filtros por período, conta, cartão, categoria e tag em todos os relatórios.
- [ ] **RF-BUS-01** Buscar lançamentos por texto ou por valor.

**Contas e dívidas — "quanto devo e o que pagar primeiro?"**
- [x] **RF-DIV-01** Lista de dívidas com juros por mês, parcelas restantes e peso de cada uma na renda.
- [x] **RF-DIV-02** Indicar qual dívida custa mais caro (sem simulação de quitação no MVP).

**Patrimônio — "quanto tenho de verdade?"**
- [ ] **RF-PAT-01** O que tem menos o que deve, numa tela só.
- [ ] **RF-PAT-02** Cadastrar à mão investimentos e bens (ex.: carro) com valor, para entrar no patrimônio.

### 3.4 Planejar compra (aba Planejar)

A meta de compra e o comparador ficam numa aba própria e usam os números do controle financeiro.

### 3.5 Meta de compra
- [ ] **RF-MET-01** Criar uma meta principal: carro, moto ou imóvel, valor e prazo desejado.
- [ ] **RF-MET-02** Ver o progresso: quanto já juntou, quanto falta e a data prevista no ritmo atual.
- [ ] **RF-MET-03** Registrar aportes na meta.
- [ ] **RF-MET-04** Avisar quando o ritmo de aportes atrasar a data prevista.

### 3.6 Comparador
- [ ] **RF-CMP-01** Comparar 3 caminhos para a meta: juntar e comprar à vista, consórcio (com e sem lance) e financiamento.
- [ ] **RF-CMP-02** Para cada caminho: parcela, prazo, custo total e quanto a mais paga em relação ao valor do bem.
- [ ] **RF-CMP-03** Usar quanto sobra por mês, calculado pelo motor a partir do controle financeiro (média dos últimos meses + recorrentes), para dizer se cada caminho cabe no orçamento.
- [ ] **RF-CMP-04** Ordenar pelo menor custo total para a pessoa, nunca pela comissão.
- [ ] **RF-CMP-05** Mostrar a comissão que o Rumo recebe em cada opção de parceiro.
- [ ] **RF-CMP-06** Deixar claras as premissas (taxa de administração, juros, rendimento usado para "juntar", data).
- [ ] **RF-CMP-07** Permitir mudar as premissas (entrada, prazo, valor do lance) e recalcular na hora.
- [ ] **RF-CMP-08** Salvar o plano escolhido, com a versão do motor que calculou.
- [ ] **RF-CMP-09** Aviso de que é uma simulação e não uma oferta de crédito.

### 3.7 Parceiros e encaminhamento
- [ ] **RF-PAR-01** Botão "quero falar com um parceiro" no plano escolhido (consórcio ou financiamento).
- [ ] **RF-PAR-02** Pedir consentimento antes de enviar qualquer dado ao parceiro, dizendo quais dados vão.
- [ ] **RF-PAR-03** Registrar o encaminhamento (lead) e o status: enviado, em conversa, contratado, desistiu.
- [x] **RF-PAR-04** Cadastro interno de parceiros com taxas e comissão (usado pelo comparador).

### 3.8 Assistente com IA
- [ ] **RF-IA-01** Conversa no app para tirar dúvidas sobre o próprio plano e as próprias contas.
- [ ] **RF-IA-02** Registrar gasto por mensagem ("gastei 40 no mercado") e confirmar antes de salvar.
- [ ] **RF-IA-03** Explicar o resultado do motor com os números do motor; a IA nunca faz a conta.
- [ ] **RF-IA-04** Recusar recomendar investimento específico e explicar por quê.
- [ ] **RF-IA-06** 🟡 WhatsApp: diagnóstico, registro de gasto por texto e áudio, e lembretes, usando a mesma API.
- [ ] **RF-IA-07** 🟡 Áudio vira texto (transcrição) antes de a IA interpretar.

### 3.9 Educação
- [ ] **RF-EDU-01** 5 lições curtas (texto e áudio) sobre compra planejada: juros, consórcio, lance, financiamento, entrada.
- [x] **RF-EDU-03** Marcar lição como concluída.

### 3.10 Lembretes
- [ ] **RF-LEM-01** Lembrete de conta a vencer.
- [ ] **RF-LEM-02** Lembrete de aporte da meta.
- [ ] **RF-LEM-03** A pessoa escolhe o canal e o horário, e pode desligar. Começa por e-mail; notificação no iPhone só funciona com o app instalado; WhatsApp 🟡.

### 3.11 Índice Rumo (simples)
- [ ] **RF-IND-01** Nota simples de organização + progresso da meta, com explicação de como melhorar.

### 3.12 Teste do Premium
- [ ] **RF-PRE-01** Botão "Quero o Premium" com preço, sem cobrança; registra o clique e agradece.

### 3.13 Painel interno (só para vocês dois)
- [ ] **RF-ADM-01** Login separado, só para administradores.
- [ ] **RF-ADM-02** Ver as métricas das hipóteses (seção 8 deste documento): diagnóstico concluído, mudança de caminho, uso na semana 4, encaminhamentos, cliques no Premium.
- [ ] **RF-ADM-03** Ver e atualizar os encaminhamentos a parceiros.
- [ ] **RF-ADM-04** Cadastrar parceiros, taxas e comissões.
- [ ] **RF-ADM-05** ⏬ Revisar uma amostra de conversas da IA (sem mostrar dados que identifiquem a pessoa).

---

## 4. Requisitos não funcionais

### 4.1 API e reaproveitamento (web + React Native)
- [ ] **RNF-API-01** API REST em NestJS com versão no caminho (`/v1/...`); mudança que quebra contrato vira `/v2`.
- [ ] **RNF-API-02** Documentação OpenAPI (Swagger) gerada pelo próprio Nest e publicada em `/docs` (só fora de produção).
- [ ] **RNF-API-03** Toda regra de negócio fica na API ou no motor; o front só mostra e envia dados.
- [ ] **RNF-API-04** Entrada validada pelos schemas de `packages/tipos` (lista de campos permitidos, nada a mais); erros sempre no mesmo formato (código, mensagem simples, campo).
- [ ] **RNF-API-05** Autenticação que funcione em web e mobile: token de acesso curto + token de renovação.
      Na web, guardado em cookie `httpOnly`; no React Native, no armazenamento seguro do aparelho.
- [ ] **RNF-API-06** Nada na API depende de recurso exclusivo do navegador (o mesmo endpoint serve web, WhatsApp e mobile).
- [ ] **RNF-API-07** Uma fonte só para os contratos: schemas em `packages/tipos`, usados para validar a API, gerar o Swagger e montar os formulários da web e do app.
- [ ] **RNF-API-08** Listas paginadas; datas em ISO 8601 com fuso `America/Sao_Paulo` na exibição.
- [ ] **RNF-API-09** Limite de requisições por usuário e por IP (proteção contra abuso).
- [ ] **RNF-API-10** Webhook do WhatsApp idempotente (a mesma mensagem reenviada não gera lançamento duplicado).

### 4.2 Motor de cálculo
- [ ] **RNF-MOT-01** Pacote TypeScript puro, sem NestJS nem React, usado pela API e pelo front.
- [ ] **RNF-MOT-02** Dinheiro sempre em **centavos inteiros**, nunca em número quebrado (float); regra de arredondamento única e documentada.
- [ ] **RNF-MOT-03** Mesmo dado de entrada → mesmo resultado, sempre (sem data ou aleatório escondido).
- [ ] **RNF-MOT-04** Testes com casos reais conferidos à mão (financiamento Price/SAC, consórcio com lance, juntar com rendimento).
- [ ] **RNF-MOT-05** Cobertura de testes de 90% ou mais no motor.
- [ ] **RNF-MOT-06** Versão do motor registrada em cada plano salvo, para dar para refazer a conta depois.

### 4.3 Segurança e LGPD
- [ ] **RNF-SEG-01** HTTPS em tudo.
- [ ] **RNF-SEG-02** Banco e backups criptografados em disco. Criptografia na aplicação (AES-256-GCM, chave em cofre, com rotação) só em texto livre sensível, conversas da IA, e-mail, telefone e CPF; valores usados em somas e relatórios ficam protegidos pelo controle de acesso.
- [ ] **RNF-SEG-03** Guardar só o necessário. (D-17) O CPF é pedido no cadastro, cifrado e mascarado na tela; só vai a um parceiro com autorização da pessoa. 🟡 Falta o ok de Oman.
- [ ] **RNF-SEG-04** Logs sem dados financeiros nem dados pessoais.
- [ ] **RNF-SEG-05** Segredos só em variáveis de ambiente (nunca no git); `.env.example` com os nomes.
- [ ] **RNF-SEG-06** Consentimentos registrados com data, versão do texto e finalidade.
- [ ] **RNF-SEG-07** Exportar e apagar dados funcionando de ponta a ponta. Combinado no M0: cada módulo novo já registra as suas tabelas na exportação e na exclusão.
- [ ] **RNF-SEG-08** Encarregado de dados (DPO) nomeado e contato publicado.
- [ ] **RNF-SEG-09** Plano de resposta a incidente escrito.
- [ ] **RNF-SEG-10** Acesso ao painel interno com segundo fator e registro de quem viu o quê.
- [ ] **RNF-SEG-11** Dependências verificadas automaticamente no CI (alerta de vulnerabilidade).
- [ ] **RNF-SEG-12** Backup diário do banco, com teste de restauração.

**Cada um só vê o que é seu**
- [x] **RNF-SEG-13** Toda rota de dados exige login e filtra pelo dono, que vem do token (nunca do corpo ou da URL). Recurso de outra pessoa responde 404.
- [x] **RNF-SEG-14** Cada endpoint tem teste automático tentando acessar dado de outro usuário, e o teste precisa falhar. IDs são UUID, nunca sequenciais.
- [ ] **RNF-SEG-15** Banco: se for Supabase, acesso público (Data API/chave `anon`) desligado, porque só a API fala com o banco; a chave de administrador nunca vai para o front nem para o git; a API usa um usuário de banco com o mínimo de permissão.

**Login por código**
- [ ] **RNF-SEG-16** Código de 6 dígitos ou mais, aleatório seguro, guardado só como hash, vale 10 minutos, uso único, no máximo 5 tentativas.
- [ ] **RNF-SEG-17** Limite de envio de códigos por contato, por IP e por dia, com teto de gasto. A resposta é igual exista a conta ou não.
- [ ] **RNF-SEG-18** Aviso no canal cadastrado quando entrar em aparelho novo; lista de aparelhos conectados com "sair de todos"; segundo fator opcional (passkey ou app autenticador).
- [ ] **RNF-SEG-19** Trocar e-mail ou celular, recuperar acesso e apagar a conta exigem confirmação no canal antigo + espera de 24 h com aviso, ou o segundo fator (proteção contra troca de chip e conta sequestrada).

**Sessões e navegador**
- [ ] **RNF-SEG-20** Token de acesso de até 15 min; token de renovação trocado a cada uso, reuso revoga a sessão inteira, validade máxima de 30 dias, guardado só como hash.
- [ ] **RNF-SEG-21** Cookies `httpOnly`, `Secure`, `SameSite=Lax`, proteção contra CSRF, CORS com lista fixa de origens; nada de token no `localStorage`.
- [ ] **RNF-SEG-22** Cabeçalhos de segurança (CSP, HSTS e outros); todo texto do usuário escapado na tela; consultas ao banco sempre parametrizadas.

**Arquivos (extratos e comprovantes)**
- [ ] **RNF-SEG-23** Aceitar só OFX, CSV, JPG, PNG, WebP e PDF, conferidos pelo conteúdo e não pela extensão; até 10 MB; nome trocado por UUID; dados de localização (EXIF) removidos das fotos.
- [ ] **RNF-SEG-24** Leitor de OFX protegido contra XML malicioso; exportação CSV protegida contra fórmula maliciosa (célula começando com `=`, `+`, `-`, `@`).
- [ ] **RNF-SEG-25** Arquivos em armazenamento privado; acesso só pelo dono, por link temporário de até 5 minutos.

**IA**
- [ ] **RNF-SEG-26** À IA vai só o mínimo para a tarefa: nada de nome, e-mail, telefone, CPF, número de conta ou foto de comprovante. A lista do que pode e do que não pode ir fica em `docs/DECISOES.md`.
- [ ] **RNF-SEG-27** Provedor de IA contratado sem uso dos dados para treino e com retenção mínima; provedor citado na política de privacidade; a pessoa sabe que está falando com uma IA.
- [ ] **RNF-SEG-28** A IA nunca age sozinha: ela propõe e a pessoa confirma. Texto de extrato e de comprovante é tratado como dado, nunca como ordem para a IA.

**WhatsApp** 🟡
- [ ] **RNF-SEG-29** O webhook confere a assinatura da Meta (`X-Hub-Signature-256`); sem assinatura válida, nada é processado.
- [ ] **RNF-SEG-30** O número de WhatsApp só é ligado à conta com código confirmado no app; áudio tem limite de tamanho e é apagado depois de transcrito.

**LGPD**
- [ ] **RNF-SEG-31** Mapa de dados em `docs/` ([MAPA-DE-DADOS.md](MAPA-DE-DADOS.md), primeira versão no M4-06): o que coleta, para quê, base legal, onde fica, quem recebe e por quanto tempo. Consentimento só para o que depende dele (parceiros, WhatsApp), separado, não pré-marcado e revogável.
- [ ] **RNF-SEG-32** Relatório de impacto (RIPD) e lista de operadores (hospedagem, banco, IA, e-mail, Meta, monitoramento) com contrato de dados, antes do beta.
- [ ] **RNF-SEG-33** Parceiro recebe só o mínimo (nome, contato, valor da meta); renda e dívidas só com consentimento item a item; cada envio registrado; a pessoa vê quem recebeu seus dados e pode revogar.
- [ ] **RNF-SEG-34** Tabela de retenção com limpeza automática (ex.: códigos em minutos, áudios após transcrever, conversas da IA em 90 dias, contas inativas após prazo definido).
- [ ] **RNF-SEG-35** Apagar a conta apaga banco, arquivos e cópias na IA e avisa os parceiros; backups expiram em até 30 dias.
- [ ] **RNF-SEG-36** Direitos do titular (acesso, correção, portabilidade, revogação, revisão de decisão automática) atendidos em até 15 dias; exportação em JSON ou CSV só depois de confirmar a identidade de novo.
- [ ] **RNF-SEG-37** Termos exigem 18 anos ou mais. Homologação e testes usam só dados fictícios.

**Auditoria, painel e segredos**
- [ ] **RNF-SEG-38** Log de auditoria separado, só de acréscimo, guardado por no mínimo 6 meses: login, falha, troca de contato, exportação, exclusão, consentimento, envio a parceiro, acesso de admin.
- [ ] **RNF-SEG-39** Filtro automático nos logs e no monitoramento de erros que remove corpo da requisição, cookies, tokens, e-mail e telefone.
- [ ] **RNF-SEG-40** Painel interno com papel de admin guardado no servidor, segundo fator obrigatório, sessão curta e dados mascarados por padrão.
- [ ] **RNF-SEG-41** Segredos de homologação e produção no cofre da hospedagem; verificador de segredos no CI e no push; teto de gasto nas chaves de IA e de envio de código.
- [ ] **RNF-SEG-42** Limites mais rígidos nas rotas caras ou sensíveis: login, envio de código, IA, upload e exportação.
- [ ] **RNF-SEG-43** Plano de incidente com responsável, como conter, prazo para avisar a ANPD e as pessoas, e um ensaio antes do beta.

### 4.4 Acessibilidade e linguagem
- [ ] **RNF-ACE-01** Seguir WCAG 2.2 nível AA.
- [ ] **RNF-ACE-04** Funcionar com leitor de tela e com o zoom do celular.
- [ ] **RNF-ACE-05** Sem tempo limite curto para preencher nada.
- [ ] **RNF-ACE-06** Valores sempre em `R$ 1.234,56` (formato brasileiro).
- [ ] **RNF-ACE-07** Textos das telas fora do código das telas (num arquivo de textos), para o 60+ e o Kids poderem ter linguagem própria depois.

### 4.5 Desempenho e disponibilidade
- [ ] **RNF-DES-01** Web: primeira tela útil em até 2,5 s num celular comum em 4G.
- [ ] **RNF-DES-02** ⏬ (a parte sem internet) Web instalável como PWA, com as telas principais abrindo sem internet (só leitura).
- [ ] **RNF-DES-03** API: 95% das respostas em até 500 ms (fora chamadas de IA).
- [ ] **RNF-DES-04** Disponibilidade alvo de 99,5% no beta.

### 4.6 Qualidade e fluxo da dupla
- [ ] **RNF-QUA-01** TypeScript em modo estrito em todos os pacotes.
- [ ] **RNF-QUA-02** Lint e formatação iguais para os dois (mesma configuração, rodando no CI).
- [x] **RNF-QUA-03** Testes de integração da API com banco de teste real, para todo endpoint que mexe em dinheiro ou em dados pessoais.
- [ ] **RNF-QUA-04** Testes de ponta a ponta (Playwright): cadastro → conta → lançamento → saldo no Início; e, a partir do M4, diagnóstico → meta → comparador → parceiro.
- [ ] **RNF-QUA-05** CI roda lint, verificação de tipos, testes e build em todo PR; PR só entra com tudo verde.
- [ ] **RNF-QUA-06** Funciona em Mac, Windows e Linux (regras do `CLAUDE.md`).
- [ ] **RNF-QUA-07** Versões de Node e do gerenciador de pacotes fixadas no projeto.
- [x] **RNF-QUA-08** Teste automático de acessibilidade (axe) nas telas principais.
- [ ] **RNF-QUA-09** Ambiente local que roda igual no Mac e no Windows (ex.: banco de desenvolvimento na nuvem, um por pessoa, em vez de Docker).
- [ ] **RNF-QUA-10** O CI roda também no Windows.

### 4.7 Operação e custos
- [ ] **RNF-OPE-01** Três ambientes: local, homologação e produção, com bancos separados.
- [ ] **RNF-OPE-02** Deploy automático da homologação a cada merge na `main`.
- [ ] **RNF-OPE-03** Monitoramento de erros (front e API) e rota de saúde (`/health`).
- [ ] **RNF-OPE-04** Medir custo por usuário de IA e WhatsApp; limite diário por usuário.
- [ ] **RNF-OPE-05** Eventos de uso para as métricas das hipóteses, sem dados pessoais.

### 4.8 Regulatório e conteúdo
- [ ] **RNF-REG-01** Textos do comparador, contrato com parceiros e forma de mostrar a comissão revisados por advogado antes do beta.
- [ ] **RNF-REG-02** Venda só por parceiros autorizados (plataforma de consórcio; correspondente bancário).
- [ ] **RNF-REG-03** Sem promessa de rendimento e sem recomendação de investimento individual.
- [ ] **RNF-REG-04** Termos de uso e política de privacidade publicados.

### 4.9 Dados e dinheiro (regras de modelagem)
- [ ] **RNF-DAD-01** Todo lançamento é feito de movimentos ("conta X, mais ou menos tanto"). Transferência = 2 movimentos que somam zero, sem categoria. Pagamento de fatura = transferência da conta para o cartão. Ajuste de saldo = tipo próprio.
- [ ] **RNF-DAD-02** Cartão é uma conta do tipo cartão. Fatura é um registro próprio, com o dia de fechamento congelado quando é criada. Cada parcela fica ligada a uma fatura. Limite disponível = limite − parcelas em aberto.
- [ ] **RNF-DAD-03** Saldo é sempre a soma dos movimentos, nunca um campo editado à mão.
- [ ] **RNF-DAD-04** Dinheiro em centavos inteiros no banco com tipo `bigint`; taxas em inteiros (pontos-base), nunca em número quebrado; no parcelamento, o centavo que sobra vai para a 1ª parcela.
- [ ] **RNF-DAD-05** Datas de lançamento, vencimento e fechamento são só datas (`AAAA-MM-DD`, sem hora). Horários de registro em UTC. Mês, fechamento e tarefas agendadas calculados no fuso de São Paulo. O motor recebe "hoje" de fora.
- [ ] **RNF-DAD-06** Competência × caixa: orçamento e relatórios usam a data da compra; fluxo de caixa usa a data em que o dinheiro sai (no cartão, o vencimento da fatura).
- [ ] **RNF-DAD-07** Todo POST que mexe em dinheiro aceita uma chave de idempotência (clique duplo e nova tentativa de rede não duplicam). Importação não duplica: FITID no OFX, código calculado no CSV, com índice único.
- [x] **RNF-DAD-08** Recorrência guarda a regra e gera as ocorrências até alguns meses à frente; ao editar, a pessoa escolhe "só esta" ou "esta e as próximas".
- [ ] **RNF-DAD-09** Edição simultânea em dois aparelhos: coluna de versão; quem salvou por último recebe aviso (409). Pagamento de fatura e conciliação numa transação só.
- [x] **RNF-DAD-10** Lançamento apagado vai para uma lixeira (exclusão lógica), e mudanças em valores ficam registradas (quem, quando, valor antigo e novo).
- [ ] **RNF-DAD-11** O motor no front só serve para pré-visualizar. O que é salvo (plano, orçamento sugerido) é recalculado na API com a versão do motor e as premissas.
- [ ] **RNF-DAD-12** Migrações: no máximo uma por PR; antes de subir, trazer a `main` e gerar a migração de novo se a `main` tiver outra; só para frente; schema do banco dividido em um arquivo por área.
- [x] **RNF-DAD-13** Um agendador de tarefas único (recorrências, lembretes, avisos de orçamento, fechamento do mês), montado até o M2.

---

## 5. Ordem sugerida (vira o Kanban)

Ordem: **M0 → M1a → M2 (com o M1b em paralelo) → M3a → M3b → M4 → M5 → M6 → M7.**
A segurança não fica toda para o fim: o que é caro de encaixar depois entra desde o M0. As tarefas de 1 a 2 dias
de M0, M1 e M2 estão em `docs/TAREFAS.md`.

| Marco | O que entra | Pode dividir assim |
|---|---|---|
| **M0 Fundação** | Monorepo, CI (Ubuntu e Windows), lint, ambientes, deploy da homologação, monitoramento, eventos de uso, textos fora das telas, formato R$, autenticação (RF-CON-01/02/03/05/06), RNF-API-01 a 09, RNF-QUA-01/02/05 a 10, RNF-SEG-01/04/05/06/11 e 13 a 22, RNF-OPE-01/02/03/05, RNF-ACE-06/07 | Por camada: A na `api` e banco, B na `web` e pacotes |
| **M1a Motor do controle** | Fatura certa pelo fechamento, parcelamento em centavos, rotativo, recorrências, saldos e transferências, retrato do mês (RNF-MOT, RNF-DAD-04/05) | A nas contas do cartão, B em recorrência e saldos |
| **M1b Motor do comparador** | Financiamento Price e SAC, juntar com rendimento, consórcio com e sem lance; pronto antes do M4 | A em financiamento e juntar, B em consórcio |
| **M2 Controle: base** | Modelo de dados (RNF-DAD), RF-NAV (estrutura), RF-CTA, RF-CAT, RF-LAN-01/02/06/07, RF-CAR, RF-DIA | Por área, cada um de ponta a ponta: A em contas e lançamentos, B em cartão e faturas |
| **M3a Controle: dia a dia** | RF-ORC, RF-CAL, RF-FLX, RF-DIV, RF-NAV-03 completo, RF-LEM-01 (lembrete de conta) | A em orçamento e fluxo, B em contas a pagar e dívidas |
| **M3b Controle: análise** | Importação (RF-LAN-03 a 05, 08 a 12), RF-REL, RF-BUS, RF-ASS, RF-PAT, RNF-SEG-23 a 25 | A em importação, B em relatórios e busca |
| **M4 Planejar compra** | RF-MET, RF-CMP, RF-PAR (parceiros carregados direto no banco), RNF-SEG-31 a 33 | A no comparador, B na meta e nos parceiros |
| **M5 Assistente** | RF-IA (app primeiro; WhatsApp 🟡), RNF-SEG-26 a 30 | A na IA, B no WhatsApp |
| **M6 Educação, lembretes, índice, Premium** | RF-EDU, RF-LEM-02/03, RF-IND, RF-PRE | Um item para cada |
| **M7 Beta** | RF-ADM, o resto de RNF-SEG, RNF-OPE-04, RNF-REG | Os dois |

**Começar já, em paralelo ao código (demora semanas):** conversa com parceiros (D-07), contratar o advogado (RNF-REG-01)
durante o M4, nomear o encarregado de dados (RNF-SEG-08), e a verificação da empresa na Meta se o WhatsApp entrar (D-04).

### 5.1 Definição de pronto (vale para todo cartão do Kanban)
- [ ] Testes escritos e passando no CI (Ubuntu e Windows).
- [ ] Textos no arquivo de textos da área, não no código da tela.
- [ ] Valores em R$ no formato brasileiro, acessibilidade básica conferida.
- [ ] Teste de que outro usuário não acessa o dado (quando a tarefa cria rota nova).
- [ ] Eventos de uso registrados, quando a tarefa alimenta alguma métrica.
- [ ] O `[x]` dos requisitos entregues marcado neste documento, no mesmo PR.

---

## 6. Decisões

**Fechadas**
- [x] **D-10** (2026-12-15) O MVP é só o Rumo Adulto. Rumo 60+ e Rumo Kids ficam para depois.
- [x] **D-11** (2026-12-15) O controle financeiro completo é o centro do app (aba principal); o planejamento de compra vira a aba "Planejar".

**Pendentes (fechar antes do marco indicado)**
- [ ] **D-04** (antes do M5) WhatsApp entra no MVP? Se sim, abrir já a verificação da empresa na Meta.
- [ ] **D-05** (antes do M0) Login por código (sem senha) ou com senha.
- [ ] **D-06** (antes do M0) Banco e hospedagem: ex. Postgres no Supabase ou Neon; web na Vercel; API no Railway, Render ou Fly.
- [ ] **D-07** (antes do M4) Percentual de comissão de consórcio e financiamento (sai das conversas com parceiros).
- [ ] **D-08** (antes do M4) A Fase 0 (teste manual com 30 pessoas) vai acontecer antes, junto ou não vai acontecer? Atenção: ela foi pensada para o produto antigo (WhatsApp + comparador) e não valida um app centrado em controle.
- [ ] **D-09** (antes do M0) Quem é A e quem é B (seção 5 e `docs/TAREFAS.md`).
- [ ] **D-12** (antes do M0) Ferramentas do monorepo (proposta na seção 2.1).
- [x] **D-13** (2026-12-15) Domínios da web e da API: web na Vercel e API no Render, e a web repassa as chamadas para a API pelo servidor do Next (`API_ORIGIN`). Os cookies ficam no endereço da web. Detalhes em `docs/DECISOES.md`.
- [x] **D-14** (antes do M0) Serviço de envio do código de login (e-mail primeiro, por custo e segurança), monitoramento de erros e agendador de tarefas.
- [x] **D-15** (2026-12-15) Nomes no código em inglês; comentários, commits, PRs e textos das telas em português.
- [x] **D-16** (2026-12-15) Metas de cada métrica para o novo foco: tabela da seção 8.
- [ ] **D-17** (antes do M4) CPF: Yure decidiu em 18/12/2026 que o MVP tem CPF, pedido já no cadastro (M2-24). Falta o ok de Oman.
- [ ] **D-18** (antes do M5) Provedor de IA e de transcrição (sem treino com os dados, retenção mínima, custo) e a lista do que pode e do que não pode ir para a IA (RNF-SEG-26, 27). Tarefa M5-01.
- [ ] **D-19** (antes do M6) Preço do Premium que o botão mostra e o que ele promete, só para medir o interesse, sem cobrança (RF-PRE-01, seção 8). Tarefa M6-01.
- [ ] **D-20** (antes do M7) Tabela de retenção com o prazo de cada dado, segundo fator do painel interno e encarregado de dados (DPO) com o contato publicado (RNF-SEG-08, 10, 34, 40). Tarefa M7-01.

---

## 7. Guardado para depois: Rumo 60+

Não faz parte do MVP. Fica aqui para não se perder o que já foi pensado; volta para as seções acima
quando o 60+ for priorizado. Antes, fechar estas decisões:
- **D-01** Promessa principal do 60+. Proposta: "saber quanto pode gastar até o benefício cair, e não cair em golpe nem em desconto que não reconhece".
- **D-02** Idade do público: 60+ (Estatuto da Pessoa Idosa) ou 65+.
- **D-03** Como o 60+ gera receita sem oferecer crédito. Proposta: plano família pago pelos filhos.

Requisitos já pensados:
- **RF-CON-04** Escolher a versão no primeiro acesso (Adulto ou 60+) e poder trocar depois.
- **RF-ORC-02** Quanto pode gastar até o próximo benefício cair, em 4 categorias com nomes simples.
- **RF-FLX-03** Lista simples dos próximos lançamentos e quanto fica na conta depois de cada um.
- **RF-DIV-03** Consignados com parcelas restantes e quanto da renda já está comprometido.
- **RF-60-01** Tela inicial com 3 respostas: quanto posso gastar até o benefício, próximas contas e quanto devo.
- **RF-60-02** Conferir os descontos do benefício e marcar os que não reconhece.
- **RF-60-03** Passo a passo para contestar desconto não reconhecido pelos canais oficiais.
- **RF-60-04** Familiar de confiança acompanhando o painel (só leitura), com consentimento.
- **RF-60-05** Alertas educativos de golpe em linguagem simples.
- **RF-60-06** Botão "falar com alguém da família" nas telas de dívida e golpe.
- **RF-60-07** Nenhuma tela do 60+ oferece crédito, consignado ou cartão.
- **RF-IA-05** Linguagem e tom da IA próprios para o 60+.
- **RF-EDU-02** Lições curtas sobre consignado, descontos no benefício e golpes.
- **RNF-ACE-02** Texto base de 18 px ou mais, alto contraste, botões de 48 px ou mais, sem gestos difíceis.
- **RNF-ACE-03** Frases curtas, sem jargão, uma ação principal por tela.

---

## 8. Métricas das hipóteses com o novo foco (D-16)

O plano original media um app de planejamento de compra. Com o controle financeiro no centro (D-11),
as métricas mudam assim. Os números-alvo foram decididos na D-16 (2026-12-15).

| Hipótese | O que medir agora | Meta (D-16) |
|---|---|---|
| **Confiança** | % que conclui o diagnóstico · % que cadastra 1 conta e 1 cartão · % que importa extrato · tempo até o 1º lançamento | 60% dos cadastrados concluem o diagnóstico em 7 dias · 50% cadastram 1 conta e 1 cartão em 7 dias · 20% importam um extrato em 30 dias · metade faz o 1º lançamento à mão em até 10 min depois do cadastro |
| **Valor do controle** (nova) | % que lança gastos em pelo menos 3 semanas do mês · avisos de saldo negativo ou orçamento estourado vistos | 35% dos ativos no mês lançam gastos à mão em 3 semanas ou mais · 60% dos avisos são vistos em até 48 h |
| **Valor do plano** | entre quem gerou um plano, % que mudou de caminho · % dos ativos que criam uma meta | 25% de quem gerou um plano muda de caminho · 30% dos ativos criam uma meta |
| **Volta** | atividade geral na semana 4 **e**, separada, volta à aba Planejar na semana 4 | 25% da turma ativos na semana 4 · 10% da turma voltam à aba Planejar na semana 4 |
| **Conversão** | contratos ÷ planos gerados **e** contratos ÷ usuários ativos | 2% dos planos gerados viram contrato · 0,5% dos ativos no mês contratam |
| **Premium** | cliques no Premium e, se der, teste de preço | 5% dos ativos no mês clicam no Premium |

Como medir: por turma da semana do cadastro, a partir de 30 pessoas na turma. "Ativo" = abriu o app e fez pelo menos uma ação
(lançar, editar, ver um aviso, gerar um plano) no período. Lançamento gerado por recorrência ou pelo diagnóstico não conta
como lançamento à mão. As metas são revistas depois das 4 primeiras turmas, com uma linha nova no `docs/DECISOES.md`.

Atenção: o controle financeiro é uma área com muita concorrência (Mobills, Organizze). O diferencial neutro do Rumo
continua sendo o comparador de caminhos. O prazo do plano original (8 semanas, 1 pessoa, escopo enxuto) precisa ser refeito.
