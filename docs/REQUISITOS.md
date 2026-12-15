# Requisitos do MVP — Rumo Adulto + Rumo 60+

Checklist do que o MVP precisa fazer. Cada requisito tem um código (ex.: `RF-CMP-03`) que vai aparecer
nas tarefas do Kanban, nos nomes de branch e nos PRs, para dar para rastrear de onde veio cada coisa.

**Como marcar**
- `[ ]` a fazer · `[x]` feito (entrou na `main` e foi testado).
- Marque o `[x]` **no mesmo PR** que entrega o requisito. O Claude de cada um deve fazer isso no `/dupla subir`.
- 🟡 = depende de uma decisão da seção 6. Não implemente antes de decidir.
- Requisito novo ou mudado: adicione aqui por PR, com código novo. Nunca reaproveite um código apagado.

Base: *Plano de MVP — Rumo* (out/2026). O protótipo existente é do Rumo Kids, que fica **fora** deste MVP.

---

## 1. Escopo

### 1.1 O que é o MVP
- **Rumo Adulto:** planejar a próxima grande compra (carro, moto ou imóvel) do jeito mais barato, comparando
  juntar dinheiro, consórcio e financiamento com os números reais da pessoa.
- **Rumo 60+:** 🟡 promessa a confirmar. **Proposta:** organizar o benefício e as contas do mês, entender o
  consignado e os descontos do benefício, e se proteger de golpes. **Sem oferecer crédito.**
- **Mesmo motor, linguagem diferente:** as contas são as mesmas para os dois públicos; muda só o texto, o visual e as telas.

### 1.2 Canais
| Canal | No MVP | Observação |
|---|---|---|
| App web (Next.js, instalável como PWA) | Sim | Painel, diagnóstico, metas, comparador |
| API (NestJS) | Sim | **Uma só API** para web, WhatsApp e o futuro app React Native |
| Assistente no WhatsApp | 🟡 Sim, no fim do MVP | Depende da verificação da empresa na Meta |
| App React Native | Não (depois) | Usa a mesma API sem mudança |

### 1.3 Fora do MVP
Rumo Kids · Open Finance automático · várias metas · metas compartilhadas · modo Casa · simulação de quitação ·
histórico do patrimônio · ranking com muitos parceiros · vídeos e trilhas completas · índice completo com score ·
monitor de CPF · voz dentro do app · cobrança de assinatura (só teste de interesse).

### 1.4 Regras que valem para tudo
- Toda conta (parcela, custo total, prazo, lance, saldo) é feita **pelo motor de cálculo**. A IA só conversa e explica.
- As opções aparecem ordenadas pelo que é **melhor para a pessoa**, com a comissão visível. Se o melhor for juntar dinheiro, o app diz isso.
- Não prometer rendimento e não recomendar investimento específico.
- No Rumo 60+, o app não oferece empréstimo nem consignado.

---

## 2. Arquitetura (resumo)

Repositório único (monorepo) com uma pasta para cada parte, para os dois poderem trabalhar sem se atropelar:

```
apps/
  web/      → Next.js (App Router) — telas do Adulto e do 60+
  api/      → NestJS — regras, banco, autenticação, WhatsApp, IA
  mobile/   → React Native (depois do MVP)
packages/
  motor/    → motor de cálculo em TypeScript puro (sem framework), com testes
  tipos/    → tipos e contratos compartilhados entre web, api e mobile
```

---

## 3. Requisitos funcionais

### 3.1 Conta e acesso — comum
- [ ] **RF-CON-01** Criar conta com e-mail ou celular, confirmada por código de uso único.
- [ ] **RF-CON-02** Entrar e sair da conta; continuar logado no mesmo aparelho.
- [ ] **RF-CON-03** Recuperar o acesso se perder o código ou trocar de celular.
- [ ] **RF-CON-04** Escolher a versão no primeiro acesso (Adulto ou 60+) e poder trocar depois no perfil.
- [ ] **RF-CON-05** Aceitar termos de uso e política de privacidade, com data e versão do texto registradas.
- [ ] **RF-CON-06** Ver, em linguagem simples, quais dados o app guarda e para quê.
- [ ] **RF-CON-07** Baixar todos os seus dados (LGPD).
- [ ] **RF-CON-08** Apagar a conta e todos os dados (LGPD), com confirmação.
- [ ] **RF-CON-09** Editar perfil: nome, cidade e data do benefício (no 60+).

### 3.2 Diagnóstico — comum
- [ ] **RF-DIA-01** Fluxo guiado em etapas, começando pelas perguntas menos sensíveis (objetivo antes de renda e dívidas).
- [ ] **RF-DIA-02** Informar renda do mês (salário, benefício, extras).
- [ ] **RF-DIA-03** Informar gastos fixos por categoria.
- [ ] **RF-DIA-04** Informar dívidas: tipo, parcela, parcelas restantes e juros (quando a pessoa souber).
- [ ] **RF-DIA-05** Informar o objetivo de compra (Adulto) ou a principal preocupação (60+).
- [ ] **RF-DIA-06** Salvar no meio e continuar depois de onde parou.
- [ ] **RF-DIA-07** Mostrar o "retrato do mês" no final: quanto entra, quanto sai, quanto sobra, quanto deve.
- [ ] **RF-DIA-08** Registrar quanto tempo a pessoa levou para concluir (métrica da hipótese "Confiança").

### 3.3 Lançamentos e extrato — comum
- [ ] **RF-LAN-01** Registrar gasto ou entrada à mão: valor, data, categoria e descrição.
- [ ] **RF-LAN-02** Editar e apagar lançamentos.
- [ ] **RF-LAN-03** Importar extrato enviado pela pessoa (arquivo OFX ou CSV dos principais bancos).
- [ ] **RF-LAN-04** Sugerir a categoria de cada lançamento importado; a pessoa confirma ou corrige.
- [ ] **RF-LAN-05** Evitar lançamento duplicado ao importar o mesmo extrato duas vezes.
- [ ] **RF-LAN-06** Contas recorrentes (aluguel, luz, parcela) cadastradas uma vez e lançadas todo mês.

### 3.4 Gestão financeira: as 4 visões — comum (linguagem muda por público)
**Orçamento — "quanto ainda posso gastar?"**
- [ ] **RF-ORC-01** Adulto: valor livre no mês e por dia; limites por categoria que a pessoa ajusta.
- [ ] **RF-ORC-02** 60+: quanto pode gastar até o próximo benefício cair, em 4 categorias com nomes simples.

**Fluxo de caixa — "o dinheiro vai faltar?"**
- [ ] **RF-FLX-01** Saldo previsto dia a dia nos próximos 30 dias.
- [ ] **RF-FLX-02** Aviso quando o saldo previsto ficar negativo, dizendo em que dia.
- [ ] **RF-FLX-03** 60+: lista simples dos próximos lançamentos e quanto fica na conta depois de cada um.

**Contas e dívidas — "quanto devo e o que pagar primeiro?"**
- [ ] **RF-DIV-01** Lista de dívidas com juros por mês, parcelas restantes e peso de cada uma na renda.
- [ ] **RF-DIV-02** Indicar qual dívida custa mais caro (sem simulação de quitação no MVP).
- [ ] **RF-DIV-03** 60+: consignados com parcelas restantes e quanto da renda já está comprometido.

**Patrimônio — "quanto tenho de verdade?"**
- [ ] **RF-PAT-01** O que tem menos o que deve, numa tela só.

### 3.5 Meta de compra — Adulto
- [ ] **RF-MET-01** Criar uma meta principal: carro, moto ou imóvel, valor e prazo desejado.
- [ ] **RF-MET-02** Ver o progresso: quanto já juntou, quanto falta e a data prevista no ritmo atual.
- [ ] **RF-MET-03** Registrar aportes na meta.
- [ ] **RF-MET-04** Avisar quando o ritmo de aportes atrasar a data prevista.

### 3.6 Comparador — Adulto
- [ ] **RF-CMP-01** Comparar 3 caminhos para a meta: juntar e comprar à vista, consórcio (com e sem lance) e financiamento.
- [ ] **RF-CMP-02** Para cada caminho: parcela, prazo, custo total e quanto a mais paga em relação ao valor do bem.
- [ ] **RF-CMP-03** Usar os números reais do diagnóstico (quanto sobra por mês) para dizer se cada caminho cabe no orçamento.
- [ ] **RF-CMP-04** Ordenar pelo menor custo total para a pessoa, nunca pela comissão.
- [ ] **RF-CMP-05** Mostrar a comissão que o Rumo recebe em cada opção de parceiro.
- [ ] **RF-CMP-06** Deixar claras as premissas (taxa de administração, juros, rendimento usado para "juntar", data).
- [ ] **RF-CMP-07** Permitir mudar as premissas (entrada, prazo, valor do lance) e recalcular na hora.
- [ ] **RF-CMP-08** Salvar o plano escolhido, com a versão do motor que calculou.
- [ ] **RF-CMP-09** Aviso de que é uma simulação e não uma oferta de crédito.

### 3.7 Parceiros e encaminhamento — Adulto
- [ ] **RF-PAR-01** Botão "quero falar com um parceiro" no plano escolhido (consórcio ou financiamento).
- [ ] **RF-PAR-02** Pedir consentimento antes de enviar qualquer dado ao parceiro, dizendo quais dados vão.
- [ ] **RF-PAR-03** Registrar o encaminhamento (lead) e o status: enviado, em conversa, contratado, desistiu.
- [ ] **RF-PAR-04** Cadastro interno de parceiros com taxas e comissão (usado pelo comparador).

### 3.8 Rumo 60+ 🟡 (proposta, confirmar a promessa antes de começar)
- [ ] **RF-60-01** Tela inicial com 3 respostas: quanto posso gastar até o benefício, próximas contas e quanto devo.
- [ ] **RF-60-02** Conferir os descontos do benefício: a pessoa lista os descontos que aparecem e marca os que não reconhece.
- [ ] **RF-60-03** Para desconto não reconhecido: passo a passo de como contestar pelos canais oficiais, sem o app agir no lugar da pessoa.
- [ ] **RF-60-04** Familiar de confiança: a pessoa convida alguém para acompanhar o painel (só leitura), com consentimento e podendo cancelar.
- [ ] **RF-60-05** Alertas educativos de golpe (falso empréstimo, falsa central do banco, Pix urgente), em linguagem simples.
- [ ] **RF-60-06** Botão "falar com alguém da família" nas telas de dívida e golpe.
- [ ] **RF-60-07** Nenhuma tela do 60+ oferece crédito, consignado ou cartão.

### 3.9 Assistente com IA — comum
- [ ] **RF-IA-01** Conversa no app para tirar dúvidas sobre o próprio plano e as próprias contas.
- [ ] **RF-IA-02** Registrar gasto por mensagem ("gastei 40 no mercado") e confirmar antes de salvar.
- [ ] **RF-IA-03** Explicar o resultado do motor com os números do motor; a IA nunca faz a conta.
- [ ] **RF-IA-04** Recusar recomendar investimento específico e explicar por quê.
- [ ] **RF-IA-05** Linguagem e tom diferentes para Adulto e 60+.
- [ ] **RF-IA-06** 🟡 WhatsApp: diagnóstico, registro de gasto por texto e áudio, e lembretes, usando a mesma API.
- [ ] **RF-IA-07** 🟡 Áudio vira texto (transcrição) antes de a IA interpretar.

### 3.10 Educação
- [ ] **RF-EDU-01** Adulto: 5 lições curtas (texto e áudio) sobre compra planejada: juros, consórcio, lance, financiamento, entrada.
- [ ] **RF-EDU-02** 60+: lições curtas sobre consignado, descontos no benefício e golpes.
- [ ] **RF-EDU-03** Marcar lição como concluída.

### 3.11 Lembretes
- [ ] **RF-LEM-01** Lembrete de conta a vencer.
- [ ] **RF-LEM-02** Lembrete de aporte da meta (Adulto).
- [ ] **RF-LEM-03** A pessoa escolhe o canal (e-mail, notificação do app, WhatsApp 🟡) e o horário, e pode desligar.

### 3.12 Índice Rumo (simples)
- [ ] **RF-IND-01** Nota simples de organização + progresso da meta, com explicação de como melhorar.

### 3.13 Teste do Premium
- [ ] **RF-PRE-01** Botão "Quero o Premium" com preço, sem cobrança; registra o clique e agradece.

### 3.14 Painel interno (só para vocês dois)
- [ ] **RF-ADM-01** Login separado, só para administradores.
- [ ] **RF-ADM-02** Ver as métricas das hipóteses (seção 5 do plano): diagnóstico concluído, mudança de caminho, uso na semana 4, encaminhamentos, cliques no Premium.
- [ ] **RF-ADM-03** Ver e atualizar os encaminhamentos a parceiros.
- [ ] **RF-ADM-04** Cadastrar parceiros, taxas e comissões.
- [ ] **RF-ADM-05** Revisar uma amostra de conversas da IA (sem mostrar dados que identifiquem a pessoa).

---

## 4. Requisitos não funcionais

### 4.1 API e reaproveitamento (web + React Native)
- [ ] **RNF-API-01** API REST em NestJS com versão no caminho (`/v1/...`); mudança que quebra contrato vira `/v2`.
- [ ] **RNF-API-02** Documentação OpenAPI (Swagger) gerada pelo próprio Nest e publicada em `/docs` (só fora de produção).
- [ ] **RNF-API-03** Toda regra de negócio fica na API ou no motor; o front só mostra e envia dados.
- [ ] **RNF-API-04** Entrada validada em DTOs; erros sempre no mesmo formato (código, mensagem simples, campo).
- [ ] **RNF-API-05** Autenticação que funcione em web e mobile: token de acesso curto + token de renovação.
      Na web, guardado em cookie `httpOnly`; no React Native, no armazenamento seguro do aparelho.
- [ ] **RNF-API-06** Nada na API depende de recurso exclusivo do navegador (o mesmo endpoint serve web, WhatsApp e mobile).
- [ ] **RNF-API-07** Tipos de requisição e resposta compartilhados em `packages/tipos` (ou gerados do OpenAPI).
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
- [ ] **RNF-SEG-02** Banco criptografado; campos mais sensíveis (renda, dívidas, CPF se houver) criptografados também na aplicação.
- [ ] **RNF-SEG-03** Guardar só o necessário; nada de CPF no MVP se não for preciso.
- [ ] **RNF-SEG-04** Logs sem dados financeiros nem dados pessoais.
- [ ] **RNF-SEG-05** Segredos só em variáveis de ambiente (nunca no git); `.env.example` com os nomes.
- [ ] **RNF-SEG-06** Consentimentos registrados com data, versão do texto e finalidade.
- [ ] **RNF-SEG-07** Exportar e apagar dados funcionando de ponta a ponta (inclui backups dentro do prazo definido).
- [ ] **RNF-SEG-08** Encarregado de dados (DPO) nomeado e contato publicado.
- [ ] **RNF-SEG-09** Plano de resposta a incidente escrito.
- [ ] **RNF-SEG-10** Acesso ao painel interno com segundo fator e registro de quem viu o quê.
- [ ] **RNF-SEG-11** Dependências verificadas automaticamente no CI (alerta de vulnerabilidade).
- [ ] **RNF-SEG-12** Backup diário do banco, com teste de restauração.

### 4.4 Acessibilidade e linguagem
- [ ] **RNF-ACE-01** Seguir WCAG 2.2 nível AA nas duas versões.
- [ ] **RNF-ACE-02** 60+: texto base grande (18 px ou mais), alto contraste, botões grandes (48 px ou mais), sem gestos difíceis.
- [ ] **RNF-ACE-03** 60+: frases curtas, sem jargão financeiro sem explicação, uma ação principal por tela.
- [ ] **RNF-ACE-04** Funcionar com leitor de tela e com o zoom do celular.
- [ ] **RNF-ACE-05** Sem tempo limite curto para preencher nada.
- [ ] **RNF-ACE-06** Valores sempre em `R$ 1.234,56` (formato brasileiro).

### 4.5 Desempenho e disponibilidade
- [ ] **RNF-DES-01** Web: primeira tela útil em até 2,5 s num celular comum em 4G.
- [ ] **RNF-DES-02** Web instalável como PWA, com as telas principais abrindo sem internet (só leitura).
- [ ] **RNF-DES-03** API: 95% das respostas em até 500 ms (fora chamadas de IA).
- [ ] **RNF-DES-04** Disponibilidade alvo de 99,5% no beta.

### 4.6 Qualidade e fluxo da dupla
- [ ] **RNF-QUA-01** TypeScript em modo estrito em todos os pacotes.
- [ ] **RNF-QUA-02** Lint e formatação iguais para os dois (mesma configuração, rodando no CI).
- [ ] **RNF-QUA-03** Testes de integração da API (Nest) para cada endpoint.
- [ ] **RNF-QUA-04** Teste de ponta a ponta (Playwright) da jornada principal de cada versão.
- [ ] **RNF-QUA-05** CI roda lint, verificação de tipos, testes e build em todo PR; PR só entra com tudo verde.
- [ ] **RNF-QUA-06** Funciona em Mac, Windows e Linux (regras do `CLAUDE.md`).
- [ ] **RNF-QUA-07** Versões de Node e do gerenciador de pacotes fixadas no projeto.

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

---

## 5. Ordem sugerida (vira o Kanban)

| Marco | O que entra | Pode dividir assim |
|---|---|---|
| **M0 Fundação** | Monorepo, CI, lint, ambientes, autenticação (RF-CON-01 a 05, RNF-API-01 a 05, RNF-QUA) | Um no `api`, outro no `web` |
| **M1 Motor** | `packages/motor` com testes (RNF-MOT) | Um faz financiamento e juntar, outro consórcio e lance |
| **M2 Diagnóstico e gestão** | RF-DIA, RF-LAN, RF-ORC, RF-FLX, RF-DIV, RF-PAT | Um na API, outro nas telas |
| **M3 Rumo Adulto** | RF-MET, RF-CMP, RF-PAR | Um público para cada um, a partir daqui |
| **M4 Rumo 60+** 🟡 | RF-60 e as variações 60+ das visões | |
| **M5 Assistente** | RF-IA (app primeiro, WhatsApp depois) | |
| **M6 Educação, lembretes, índice, Premium** | RF-EDU, RF-LEM, RF-IND, RF-PRE | |
| **M7 Beta** | RF-ADM, RNF-SEG, RNF-OPE, RNF-REG | Os dois |

---

## 6. Decisões pendentes (fechar antes do marco indicado)

- [ ] **D-01** (antes do M4) Promessa principal do Rumo 60+ — a proposta está em 1.1 e 3.8.
- [ ] **D-02** (antes do M0) Idade do público sênior: 60+ (Estatuto da Pessoa Idosa) ou 65+.
- [ ] **D-03** (antes do M4) Como o 60+ gera receita, já que não vai oferecer crédito: plano família, benefício corporativo ou outro.
- [ ] **D-04** (antes do M5) WhatsApp entra no MVP? Se sim, abrir já a verificação da empresa na Meta.
- [ ] **D-05** (antes do M0) Login por código (sem senha) ou com senha.
- [ ] **D-06** (antes do M0) Banco e hospedagem: ex. Postgres no Supabase ou Neon; web na Vercel; API no Railway, Render ou Fly.
- [ ] **D-07** (antes do M3) Percentual de comissão de consórcio e financiamento (sai das conversas com parceiros).
- [ ] **D-08** (antes do M3) A Fase 0 (teste manual com 30 pessoas) vai acontecer antes, junto ou não vai acontecer?
- [ ] **D-09** (antes do M0) Quem é dono de cada área no começo (ex.: Yure no `web`, Oman no `api`).
