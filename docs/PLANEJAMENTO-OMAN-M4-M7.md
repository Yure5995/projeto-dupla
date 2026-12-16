# Planejamento de Oman para M4 a M7

Este detalhamento complementa a divisão em `TAREFAS.md`. Os responsáveis propostos para novos itens seguem a divisão por área e devem ser validados no planejamento de cada marco.

## M4 · Planejar compra (#50)

| Tarefa | Entrega de Oman | Aceite verificável |
|---|---|---|
| M4-08 | Progresso de meta no motor | Aportes em centavos, progresso e falta até a meta, previsão disponível quando há ritmo suficiente e aviso quando ultrapassa o prazo. Meta atingida e ausência de aportes têm respostas próprias. |
| M4-09 | API de meta e aportes | Uma meta principal por espaço, aportes isolados por dono e operação repetida sem duplicar aporte. O endpoint fornece ao comparador valor e prazo da meta. Um PR de migração. |
| M4-10 | Tela de Planejar e progresso | Criar/editar meta, registrar aporte, exibir valor atingido e restante, prazo previsto e aviso de ritmo. Registrar volta ao plano conforme a seção 8. |
| M4-11 | Catálogo de parceiros | Script idempotente, tipos, taxas e comissão com vigência. Dados fictícios em homologação até definir D-07. Um PR de migração. |
| M4-12 | Encaminhamento e consentimento | Validar plano/dono/parceiro, registrar dados efetivamente compartilhados, repetir envio sem duplicar lead e disponibilizar histórico e revogação. Alinhar a entrega ao parceiro e a D-17 antes da integração. Um PR de migração. |
| M4-13 | Tela de parceiro | Exibir dados por item, permitir aceite separado, acompanhar status, consultar o histórico e revogar. Tratar erros sem perder o estado da tela. |
| M4-06 / M4-14 | Revisão do mapa de dados e contribuição ao RIPD | Inventariar os fluxos de meta, aporte, parceiro e consentimento, confirmando operadores, origem, destinatário e retenção com o responsável pela revisão. |

Entregar a Yure os contratos de leitura da meta e do catálogo antes do comparador. O teste completo do M4-07 precisa da tela e da API de diagnóstico (M2-13/14), além dos pré-requisitos já listados no M4.

## M5 · Assistente (#51)

| Entrega | Responsável proposto | Dependência e aceite |
|---|---|---|
| Sessão de conversa, ferramentas de leitura da conta e explicação do motor (RF-IA-01, 03) | A, revisão B | M4 e contratos de controle. A IA explica resultados produzidos pelo motor e as ferramentas só acessam o espaço da sessão. |
| Contrato de minimização e provedor (RNF-SEG-26, 27) | A e B | Registrar no repositório os campos permitidos e proibidos, retenção e política do provedor. O app identifica a conversa como IA. |
| Proposta e confirmação de gasto (RF-IA-02, RNF-SEG-28) | A na API e B na tela | M2-04/05. A proposta mostra valor, conta e categoria editáveis. Só a confirmação cria lançamento e repetir o pedido não duplica a gravação. |
| Tela de conversa e estados de segurança (RF-IA-01, 03, 04) | B | Mostrar origem de números, saída indisponível, confirmação e resposta quando houver pedido de recomendação individual. Testar o fluxo por teclado. |
| Canal WhatsApp e transcrição (RF-IA-06, 07, RNF-SEG-29, 30) | A na integração e B na vinculação e experiência | Opcional após a conversa no app. Vincular número após confirmação no app, validar assinatura antes de processar e limitar/apagar áudio após transcrever. |

## M6 · Educação, lembretes, índice e Premium (#52)

| Entrega | Responsável proposto | Dependência e aceite |
|---|---|---|
| Cinco lições em texto e áudio, com progresso (RF-EDU-01, 03) | B | Conteúdo revisado, alternativa em texto, reprodução sob comando e conclusão que permanece em outro acesso. |
| Preferências e envio do lembrete de aporte (RF-LEM-02, 03) | A no agendamento, B nas preferências | Meta e agendador. Escolher canal e horário, desligar sem reativação automática. Começar por e-mail e destacar estados de entrega; WhatsApp depende do M5. |
| Índice explicável (RF-IND-01) | A no cálculo e B na tela | Dados de organização e progresso de meta. Exibir fatores, período e ação para melhorar; ausência de dados tem estado próprio. |
| Interesse em Premium (RF-PRE-01) | B | Preço confirmado antes da publicação. Botão registra a intenção e agradece, sem pedido de cartão, checkout ou cobrança. |

## M7 · Beta (#53)

| Entrega | Responsável proposto | Dependência e aceite |
|---|---|---|
| Login administrativo e segregação de acesso (RF-ADM-01, RNF-SEG-40) | A na sessão e B na tela | A API valida papel, segundo fator e sessão curta; o painel começa com dados mascarados. Testar acesso negado a pessoa sem papel. |
| Painéis de métricas, leads e parceiros (RF-ADM-02 a 04) | B na interface e A nos agregados | M4/M6 e métricas da seção 8. Ver estados e atualizar leads, vigências, taxas e comissões com auditoria. |
| Amostra anonimizada de conversas (RF-ADM-05) | B, opcional | M5 e política de retenção. Revisão com dados identificáveis removidos e acesso auditado. |
| Retenção, exclusão e direitos (RNF-SEG-34 a 37) | A nos jobs, B nas telas e fluxos | Inventário do M4. Testar limpeza e exclusão entre fornecedores, reautenticação para exportação e estados de solicitação. Revisar termos e homologação fictícia. |
| Auditoria, logs, segredos, limites e incidentes (RNF-SEG-38 a 43, RNF-OPE-04) | A na implementação e B na revisão dos fluxos | Verificar filtragem nos logs, métricas de custo sem conteúdo pessoal, tetos e resposta a incidentes em ensaio. |
| Liberação do beta (RNF-REG-01 a 04) | Ambos | Checagem de parceiros, revisão jurídica prevista nos requisitos e publicação dos textos. Registrar evidências e responsáveis antes de habilitar o beta. |
