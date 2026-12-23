# Ideias para o MVP

Lista do brainstorm de Yure em 2026-12-18. **As 84 entram no MVP**, com o ok dos dois no mesmo dia.

Cada ideia é um requisito na seção 3.14 do `REQUISITOS.md`, com o mesmo número (a 9 é o RF-IDE-09).
As tarefas vêm depois da data e da ordem (D-25). As questões de IA ficam para o fim (D-18).

**O que significa a coluna "Precisa de"**

- **Motor:** conta nova no motor de cálculo. Nenhuma conta é feita pela IA.
- **IA:** entender texto ou áudio, ler foto ou explicar. Depende da D-18.
- **Itens da nota:** produtos e preços guardados, que só existem depois da ideia 3.
- **Fonte externa:** dado que não vem da pessoa. A fonte ainda precisa ser escolhida.
- **Parceiro**, **Jurídico:** depende de contrato ou do advogado.
- **Grupo:** mais de uma pessoa vendo os mesmos dados.

## 1. Assistente, notas e dívidas

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 1 | Gasto por texto | A pessoa escreve, a IA pergunta só o que falta e a pessoa confirma | IA |
| 2 | Gasto por áudio no app | O mesmo da 1, falando | IA |
| 3 | Nota por foto | Lê mercado, CNPJ, itens e preços, e confere a soma com o total | IA |
| 4 | Comparar mercados e histórico | Diz onde cada item, ou a compra toda, costuma sair mais barato | IA, Motor, Itens da nota |
| 5 | Quitação de dívida | Compara continuar pagando, adiantar, trocar a dívida e fazer acordo | Motor, Fonte externa, Parceiro, Jurídico |

## 2. Economizar e decidir

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 6 | Lista de compras esperta | Diz em qual mercado a lista inteira sai mais barata | IA, Itens da nota |
| 7 | Aviso de preço | Avisa quando um produto subiu desde a última compra | Itens da nota |
| 8 | Assinaturas esquecidas | Soma as assinaturas e pergunta se a pessoa ainda usa | Tela |
| 9 | "Posso comprar?" | Mostra o efeito da compra no mês e na meta | IA, Motor |
| 10 | À vista ou parcelado | Compara o desconto à vista com as parcelas | Motor |
| 11 | Economia que vira meta | Gastou menos que o normal: oferece registrar a diferença como aporte | Motor |
| 12 | "E se eu guardar mais?" | Mostra na hora a nova data da meta | Motor |
| 13 | Custo real do bem | Soma seguro, IPVA, combustível e manutenção à parcela | Motor, Fonte externa |

## 3. Hábito e imprevistos

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 14 | Resumo da semana em áudio | 30 segundos com o que aconteceu e o próximo passo | IA |
| 15 | Conversa pós-salário | Sugere como dividir entre contas, dívida e meta | IA, Motor |
| 16 | Meta em dupla | Duas pessoas juntam para o mesmo bem | Grupo |
| 17 | "Vai faltar dinheiro" | Avisa o dia e sugere uma saída | Motor |
| 18 | Gastos do ano | IPVA, matrícula e Natal viram um valor guardado por mês | Motor |
| 19 | Conta fora do normal | Avisa quando uma conta vem muito acima da média | Motor |
| 20 | Modo apertado | Perdeu renda: monta o mês mínimo, o que pagar primeiro e o que cortar | Motor |
| 21 | Roteiro de negociação | Prepara o que falar com o banco e treina a conversa | IA |
| 22 | Raio-x do contrato | Foto do contrato: explica juros, seguros embutidos e custo total | IA, Motor, Jurídico |

## 4. Comprar o bem grande e voltar ao app

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 23 | "Essa proposta é boa?" | Foto da proposta: compara com os outros caminhos | IA, Motor |
| 24 | Pronto para comprar | Lista de documentos, entrada e custos de cartório ou transferência | Fonte externa |
| 25 | Depois da compra | Avisa quando vale adiantar parcela ou fazer portabilidade | Motor, Fonte externa |
| 26 | Marcos da meta | Comemora as etapas ("já pagou as 4 rodas") | Tela |
| 27 | Retrospectiva do ano | Resumo para compartilhar, sem valores | Tela |
| 28 | Desafio do mês | Mostra quantos dias a meta adianta | Motor |
| 29 | Salário próprio | Renda variável: quanto pegar por mês e quanto guardar nos meses bons | Motor |

## 5. Proteção e menos trabalho

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 30 | "Isso é golpe?" | Aponta sinais de golpe numa mensagem ou oferta, sem garantir que é seguro | IA, Jurídico |
| 31 | Cobrança estranha | Compra repetida, tarifa nova ou assinatura que voltou | Motor |
| 32 | Garantias | Guarda o prazo da garantia e avisa antes de vencer | IA, Itens da nota |
| 33 | Lançar sem abrir o app | Botão na tela inicial do celular que já começa a ouvir | IA, testar o que o PWA permite |
| 34 | Boleto por foto | Vira conta a pagar com lembrete | IA |
| 35 | Pergunte qualquer coisa | "Quanto gastei com farmácia este ano?" | IA |

## 6. Vida no Brasil, família e receita

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 36 | 13º, férias e FGTS | Simula o melhor uso: quitar dívida ou dar entrada | Motor, Fonte externa |
| 37 | Pasta do Imposto de Renda | Junta os recibos de saúde e educação do ano | Guardar arquivos (DEC-08) |
| 38 | Emprestei para alguém | Quem deve, quanto, e um lembrete educado para enviar | Tela |
| 39 | Dividir a conta | Foto da nota do bar, e cada um vê a sua parte | IA, Itens da nota |
| 40 | Mesada | O filho tem a própria meta e os pais acompanham | Grupo, Jurídico |
| 41 | Cuidar dos pais | Com autorização deles, o filho recebe os avisos | Grupo, Jurídico |
| 42 | Comissão de parceiros | Sempre visível, e nunca muda a ordem | Parceiro |
| 43 | Rumo Plus | 14 dias de teste; depois é preciso um plano pago: R$ 20,00 por mês, R$ 30,00 com IA ou R$ 40,00 para duas pessoas, com IA (D-19). Áudio, foto e comparações sem limite ainda não têm plano definido | Cobrança, Jurídico |
| 44 | Rumo para empresas | A empresa paga como benefício para os funcionários | Parceiro, Jurídico |

## 7. Carro e moto

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 45 | Custo por km | Foto da bomba: mostra quanto custa rodar | IA, Motor |
| 46 | Álcool ou gasolina | Responde pelo consumo real do carro | Motor |
| 47 | Agenda do carro | IPVA, licenciamento, seguro e revisão | Fonte externa |
| 48 | Ter carro ou andar de app | Compara pelo uso da pessoa | Motor |
| 49 | Ajudante do usado | O que olhar e perguntar antes de comprar | Texto |

## 8. Casa

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 50 | Alugar ou comprar | Compara com os números da pessoa | Motor |
| 51 | Até quanto posso pagar | Valor de imóvel que cabe na renda | Motor |
| 52 | Reforma sem susto | Orçamento por etapa | Tela |
| 53 | Custo da mudança | Caução, frete e móveis | Tela |
| 54 | Vilões da luz | Quais aparelhos mais pesam na conta | Motor, Fonte externa |

## 9. Mercado

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 55 | Inflação da sua casa | Quanto subiu o que a pessoa compra | Motor, Itens da nota |
| 56 | Encolheu | Avisa quando o pacote diminuiu e o preço não | Itens da nota |
| 57 | Vai acabar | Estima quando um produto de casa acaba | Motor, Itens da nota |
| 58 | Cardápio barato | Monta a semana com o que está em conta | IA, Itens da nota |
| 59 | Soma no corredor | A pessoa fala os preços e ele avisa perto do limite | IA |

## 10. Comportamento

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 60 | Preço em horas de trabalho | "Esse tênis custa 3 dias seus" | Motor |
| 61 | Espera 24 horas | Guarda o desejo e pergunta no dia seguinte | Tela |
| 62 | Seu padrão | "Você gasta o dobro nas sextas" | Motor |
| 63 | Valeu a pena? | A pessoa avalia a compra e vê o que aprendeu | Tela |
| 64 | Áudio para mim mesmo | Grava o motivo da meta para ouvir quando pensar em desistir | Guardar arquivos (DEC-08) |

## 11. IA companheira

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 65 | Escolher o jeito dela | Calma, direta ou brincalhona | IA |
| 66 | Reunião do mês | 5 minutos de conversa para planejar | IA |
| 67 | Explica fácil | Termos do banco em palavras simples | IA |
| 68 | Simulador de vida | "E se eu tiver um filho ou trocar de emprego?" | IA, Motor |

## 12. Trabalho e renda

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 69 | CLT ou PJ | Compara o que sobra de verdade | Motor, Fonte externa |
| 70 | Quanto cobrar | Preço da hora para autônomo | Motor |
| 71 | MEI separado | Dinheiro da empresa longe do pessoal | Segundo espaço por pessoa |
| 72 | Alertas do MEI | Guia mensal e limite de faturamento | Fonte externa |
| 73 | Renda extra com alvo | Quanto falta ganhar para a meta chegar antes | Motor |

## 13. Com outras pessoas

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 74 | Conta justa do casal | Cada um paga conforme a renda | Motor, Grupo |
| 75 | Viagem em grupo | Quem pagou o quê e o acerto final | Motor, Grupo |
| 76 | Festa ou casamento | Orçamento, fornecedores e parcelas | Tela |
| 77 | Turma da meta | Pessoas com o mesmo sonho se motivam, sem valores | Grupo, moderação |

## 14. Segurança

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 78 | Quanto tempo eu aguento | Meses que a reserva cobre sem renda | Motor |
| 79 | Esconder valores | Um toque esconde tudo na tela | Tela |
| 80 | Pasta de emergência | O que a família precisa saber se algo acontecer | Grupo, Jurídico |

## 15. Crescer

| Nº | Ideia | O que faz | Precisa de |
|---|---|---|---|
| 81 | Calculadoras abertas no site | Usar sem cadastro e depois salvar no app | Tela |
| 82 | Convide e ganhe | Os dois recebem um mês do Plus | Ideia 43 |
| 83 | Cartão da meta | Imagem para postar, sem valores | Tela |
| 84 | Teste rápido | "Qual é o seu jeito com dinheiro?" | Texto |

## Proposta de ordem

As 84 ficam guardadas aqui e todas entram até o fim do MVP. A ordem continua as ondas 1 a 5 do `TAREFAS.md`.
A ordem está combinada entre os dois (D-25, 2026-12-22). Falta a data. Cada ideia vai de ponta a ponta com uma pessoa só
(motor, API e tela), para não ficar uma esperando a outra.

### Ondas 6 a 9: as que não esperam decisão

| Onda | Foco | Yure (A) | Oman (B) |
|---|---|---|---|
| 6 | Rápidas e base | 10 À vista ou parcelado · 60 Preço em horas de trabalho · 78 Quanto tempo eu aguento · 51 Até quanto posso pagar · 46 Álcool ou gasolina | 81 Calculadoras abertas no site · 79 Esconder valores · 84 Teste rápido · 24 Pronto para comprar · 49 Ajudante do usado |
| 7 | Meta e avisos | 17 "Vai faltar dinheiro" · 19 Conta fora do normal · 31 Cobrança estranha · 18 Gastos do ano · 73 Renda extra com alvo | 12 "E se eu guardar mais?" · 8 Assinaturas esquecidas · 26 Marcos da meta · 28 Desafio do mês · 83 Cartão da meta |
| 8 | Decisões grandes | 50 Alugar ou comprar · 13 Custo real do bem · 48 Ter carro ou andar de app · 69 CLT ou PJ · 70 Quanto cobrar · 20 Modo apertado · 29 Salário próprio | 52 Reforma sem susto · 53 Custo da mudança · 76 Festa ou casamento · 38 Emprestei para alguém · 61 Espera 24 horas · 63 Valeu a pena? |
| 9 | Vida real | 36 13º, férias e FGTS · 25 Depois da compra · 71 MEI separado · 72 Alertas do MEI | 62 Seu padrão · 54 Vilões da luz · 47 Agenda do carro · 27 Retrospectiva do ano · 11 Economia que vira meta |

A 42 (comissão de parceiros) não aparece porque já é feita no M4-03 e no M4-05.

**O que vem primeiro dentro da ordem**

- **A 81 abre a onda 6.** Ela cria a página de calculadoras, e as 10, 46, 48, 50, 51, 54, 69 e 70 só acrescentam
  a sua.
- **A 52 vem antes da 53 e da 76.** Reforma, mudança e festa usam a mesma base: um projeto com etapas e valores.
- **As 17, 19, 31 e 62 entram na rota de alertas que já existe** (M3-03). Uma por vez, para não dar conflito.
- **A 8 depende da lista de assinaturas** (M3-27), e a parte de assinatura da 31 também.
- **As 11, 12, 26, 28, 73 e 83 dependem da meta** na API e na tela (M4-09 e M4-10).
- **As 13, 25, 36, 47, 54, 69 e 72 usam dados de fora**, como impostos e taxas. Começam com a pessoa digitando o valor
  quando der. Tabela de imposto precisa de fonte oficial e data.

### Onda 10: entram quando a decisão sair

Podem ser adiantadas se a decisão sair antes.

| Espera | Ideias |
|---|---|
| D-21, quem vê o quê | 16 Meta em dupla · 74 Conta justa do casal · 75 Viagem em grupo · 77 Turma da meta |
| D-21 e D-23, advogado | 40 Mesada · 41 Cuidar dos pais · 80 Pasta de emergência |
| D-23, advogado | 5 Quitação de dívida · 44 Rumo para empresas |
| D-22, cobrança (a 43 também passa pelo advogado, D-23) | 43 Rumo Plus · 82 Convide e ganhe |
| DEC-08, guardar arquivos | 37 Pasta do Imposto de Renda · 64 Áudio para mim mesmo |

Na 5, a comparação das opções não depende do advogado e pode entrar na onda 8. Só o acordo e os parceiros esperam.

### Onda 11: IA, por último

Começa pela D-18 e pelas tarefas M5-02 a M5-08, com a M5-14, a M7-09 e a M7-14 junto. Os donos são divididos nessa hora.

| Passo | Ideias |
|---|---|
| 1. Base | 1 Gasto por texto · 2 Gasto por áudio no app · 35 Pergunte qualquer coisa · 67 Explica fácil · 65 Escolher o jeito dela · 33 Lançar sem abrir o app |
| 2. Conselhos | 9 "Posso comprar?" · 15 Conversa pós-salário · 68 Simulador de vida · 66 Reunião do mês · 14 Resumo da semana em áudio · 21 Roteiro de negociação |
| 3. Fotos | 3 Nota por foto · 34 Boleto por foto · 39 Dividir a conta · 45 Custo por km · 32 Garantias |
| 4. Mercado | 4 Comparar mercados e histórico · 7 Aviso de preço · 55 Inflação da sua casa · 56 Encolheu · 57 Vai acabar · 6 Lista de compras esperta · 58 Cardápio barato · 59 Soma no corredor |
| 5. Documentos e golpes | 23 "Essa proposta é boa?" · 22 Raio-x do contrato · 30 "Isso é golpe?" |

As de mercado dependem da 3, porque é ela que guarda os produtos e os preços.

**Depois da onda 11:** ensaio de incidente e liberação do beta (M7-16 e M7-17), que saem da onda 5 e passam para o fim.

## O que muda nas regras

Regras que as ideias mudam. As do item 1.3 já foram ajustadas no `REQUISITOS.md`; as outras esperam a decisão indicada.

| Regra de hoje | Ideias | O que precisa mudar |
|---|---|---|
| Voz dentro do app está fora do MVP (1.3) | 2, 14, 33, 59 | Pôr a voz no MVP |
| Simulação de quitação está fora do MVP (1.3, RF-DIV-02) | 5 | Pôr no MVP |
| Metas compartilhadas e modo Casa estão fora do MVP (1.3) | 16, 40, 41, 74 | Pôr no MVP, com regra de quem vê o quê (D-21) |
| Cobrança de assinatura está fora do MVP (1.3) | 43, 82 | Escolher o meio de pagamento (D-22) e o preço (D-19) |
| Foto de comprovante não vai para a IA (RNF-SEG-26) | 3, 34, 39, 45 | D-18. Proposta: permitir com aviso, sem treino com os dados e apagando a foto depois |
| Vai para a IA só o mínimo, sem dados pessoais (RNF-SEG-26) | 22, 23, 30 | D-18: decidir se foto de contrato, proposta e mensagem pode ir |
| CPF não é coletado (D-17, proposta) | 5 | D-17: só se o parceiro de acordo exigir |
| Uso só para 18 anos ou mais (RNF-SEG-37) | 40 | D-23: decidir como o filho usa, com o advogado |

## O que continua valendo

- A IA nunca salva sozinha: ela propõe e a pessoa confirma (RNF-SEG-28).
- A conta é do motor. A IA entende, junta nomes parecidos de produtos e explica (RF-IA-03).
- A ordem das opções é a melhor para a pessoa, com a comissão visível (RF-CMP-04).
- Nada de recomendar investimento específico (RF-IA-04). Vale também para a 15 e a 36.

## Já existe uma parte

- **1:** o RF-IA-02 já prevê gasto por mensagem; falta a pergunta para completar.
- **5:** a lista de dívidas e a mais cara já estão prontas (RF-DIV-01 e 02).
- **8 e 31:** assinaturas já têm requisito (RF-ASS-01 e 02).
- **12:** o progresso da meta já está no motor (M4-08).
- **17:** o aviso de saldo negativo já existe (RF-FLX-02); falta sugerir a saída.
- **23:** a comparação dos caminhos já está no motor (M4-01).
- **35:** é parte da conversa do RF-IA-01.
- **42:** já está nos requisitos (RF-CMP-05 e RF-PAR-04).

## O que falta decidir

1. **D-25:** a nova data de lançamento, marcada depois da onda 6.
2. **D-21:** quem vê o quê quando mais de uma pessoa usa os mesmos dados.
3. **D-22 e D-19:** como cobrar o Rumo Plus e o preço.
4. **D-23:** o que passa pelo advogado. Demora semanas, então vale começar cedo.
5. **D-24:** comparar mercados só com as notas da própria pessoa ou também com as de outras.
6. **DEC-08 e D-20:** onde guardar arquivos e por quanto tempo.
7. **D-04:** se o áudio também entra pelo WhatsApp.
8. **D-18, por último:** qual IA usar, o gasto por pessoa e a regra da foto.
