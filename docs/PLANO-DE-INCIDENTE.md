# Plano de incidente

O que fazer se algo der errado com os dados ou com o app (RNF-SEG-09 e 43, tarefa M7-16).

> **Rascunho. Ainda não vale.** Falta o acordo dos dois, a revisão do advogado (⚖️) e o ensaio (seção 9).
> ✏️ = só Yure e Oman decidem. O repositório é público: contatos, contas e casos reais ficam **fora daqui**.

## 1. Os primeiros 15 minutos

1. **Avise o outro**, por ligação. Se não atender em 10 minutos, comece sem ele.
2. **Anote a hora** em que souberam. Se dados de pessoas foram afetados, o prazo legal conta a partir desse conhecimento.
3. **Pare o dano** com o passo do caso certo (seções 3 a 7).
4. **Guarde as provas antes de limpar.** Tire cópia dos logs da hospedagem, que somem com o tempo, e crie uma branch do
   banco no Neon com o estado atual. Ela tem dados reais: ninguém mais acessa, e é apagada quando o caso fechar.
5. **Abra o registro** (seção 8), mesmo que pareça pouco.

Não apague logs, não conte em rede social e não ponha detalhes em issue, PR ou chat de IA.

## 2. Quem faz o quê

| Papel | O que faz | Quem |
|---|---|---|
| **Conduz** | Decide, controla o prazo, escreve o registro e os avisos | ✏️ |
| **Conserta** | Para o dano, guarda as provas, corrige e testa | ✏️ |
| **Substituto** | Assume se um dos dois não atender | ✏️ |
| **Encarregado de dados** | Envia o aviso à ANPD e responde às pessoas | ✏️ (D-20, #196) |
| **Advogado** | Confirma se precisa avisar e revisa os textos | ✏️ |

Cada um precisa conseguir entrar na hospedagem, no banco e no e-mail sem depender do outro. ✏️ Onde fica a lista de
contatos e acessos (fora do repositório): ______

## 3. Vazamento de dados

Sinais: dados de alguém aparecem para outra pessoa, uma cópia do banco circula, um acesso ao painel que ninguém fez.

1. **Se o vazamento continua, tire a API do ar**: suspenda o serviço de produção na hospedagem. Fora do ar é melhor
   que vazando.
2. **Feche a porta:** desfaça a publicação que causou o erro ou troque a chave usada (seção 5).
3. **Derrube as sessões** se houver chance de acesso indevido (quadro abaixo).
4. **Descubra o tamanho:** quais dados, de quantas pessoas, desde quando. A tabela `security_events` mostra entradas,
   exportações e acessos do painel. Ela não guarda IP. O que o Rumo guarda está no [MAPA-DE-DADOS.md](MAPA-DE-DADOS.md).
5. Se veio de um fornecedor, peça a ele por escrito o que houve e quando.
6. **Decida sobre o aviso** (seção 8).

No banco, o e-mail, as observações e as conversas com o assistente ficam cifrados. **Valores e descrições dos
lançamentos, não.** Conte com eles expostos se o banco vazar.

> **Como derrubar sessões.** Não existe botão para isso. No console do banco de produção, com o dono do banco:
>
> ```sql
> -- todas as pessoas; para uma só, acrescente: AND user_id = '<id>'
> UPDATE sessions SET revoked_at = now(), revoked_reason = 'incident' WHERE revoked_at IS NULL;
> -- painel interno
> UPDATE admin_sessions SET revoked_at = now() WHERE revoked_at IS NULL;
> ```
>
> Vale na chamada seguinte. Trocar a `SESSION_TOKEN_KEY` **não** desconecta ninguém: o app renova o acesso sozinho.

## 4. Conta invadida

**De uma pessoa usuária.** O código de entrada vai por e-mail, então o e-mail dela pode estar invadido também.

1. Peça que ela **proteja primeiro o e-mail** (senha nova e verificação em duas etapas).
2. Depois, em **Mais → Segurança**: "Sair de todos os aparelhos". Se houver troca de e-mail que ela não pediu,
   "Cancelar a troca". A troca só vale depois de 24 horas.
3. Se ela não consegue entrar, confirme quem é antes de mexer. ✏️ Como confirmar: ______
4. Veja em `security_events` o que foi feito na conta, principalmente exportação e troca de e-mail.

**Do painel interno.** Tire o papel da pessoa com `admins.js retirar` ([PAINEL-ADMIN.md](PAINEL-ADMIN.md)): vale na
chamada seguinte. Confira os eventos `admin_access` e trate como vazamento se algum dado foi visto.

**De um de nós** (hospedagem, banco, e-mail ou GitHub). Quem não foi invadido age: tira o acesso do outro, encerra as
sessões naquele serviço e troca **todas** as chaves que a conta enxergava (seção 5).

## 5. Chave exposta

Chave que apareceu no git, num print ou num chat está exposta, mesmo que tenha sido apagada depois. **Troque a chave;
apagar o commit não resolve.**

| Chave | Como trocar | Cuidado |
|---|---|---|
| Senha do banco (`DATABASE_URL`, `MIGRATION_DATABASE_URL`) | Senha nova no Neon, depois na hospedagem | A API cai entre um passo e outro |
| `RESEND_API_KEY` | Criar outra no Resend, pôr na hospedagem e revogar a antiga | Se já houve abuso, revogue antes. Ninguém entra até a nova valer |
| `SESSION_TOKEN_KEY` | Valor novo na hospedagem | Impede acesso forjado. Não desconecta ninguém |
| `DATA_ENCRYPTION_KEYS` | Passos do [CHAVES-E-BACKUP.md](CHAVES-E-BACKUP.md) | Tirar a antiga cedo demais perde dados. O banco copiado antes continua aberto para quem tem a chave antiga |
| `BLIND_INDEX_KEY` | **Não troque.** Sem ela ninguém entra | Ainda não há um jeito pronto de trocar (seção 10) |
| Chaves do backup | Criar outras no armazenamento e no GitHub. Se for a chave privada, criar um par novo | As cópias antigas abrem com a privada antiga |
| Chave da IA (quando existir) | Revogar no provedor e criar outra | Desligue o assistente enquanto isso (seção 7) |

Depois, veja nos painéis se a chave foi usada por outra pessoa. Se ela dava acesso a dados, siga a seção 3.

## 6. Banco fora do ar

1. Veja a página de status do Neon e o log da API. O endereço `/health` responder **não prova** que o banco está bem:
   abra uma tela com dados.
2. Se a queda é do Neon, espere e avise quem usa. ✏️ Por onde avisar: ______
3. Se foi uma publicação nossa, volte à versão anterior. Migração já aplicada não volta sozinha: olhe antes.
4. Se dados sumiram ou foram trocados, **suspenda a API** para não gravar por cima. O Neon volta só até 6 horas no
   plano grátis. Passou disso, é o backup, restaurado numa branch nova ([CHAVES-E-BACKUP.md](CHAVES-E-BACKUP.md)).
5. Confira os totais antes de reabrir.

Perder dados ou ficar sem acesso a eles também pode ser incidente para a ANPD. Passe pela seção 8.

## 7. IA respondendo mal

Vale para conselho de investimento, promessa de rendimento, número inventado, ofensa ou dado de outra pessoa.

1. **Desligue o assistente:** `AI_PROVIDER=off` na hospedagem e espere a API subir. O resto do app continua.
2. Guarde a pergunta e a resposta, com autorização de quem relatou e sem dados pessoais no texto.
3. **Apareceu dado de outra pessoa?** É vazamento: seção 3.
4. Se alguém pode ter decidido algo com a resposta errada, avise e corrija.
5. Ponha o caso no roteiro de avaliação (#232). Só religue quando ele passar e os dois concordarem.

## 8. Avisar e registrar

### Precisa avisar?

Avise a ANPD **e** as pessoas quando as duas respostas forem "sim" (Regulamento, arts. 4º e 5º):

1. Pode afetar de forma importante os direitos das pessoas? Exemplos: fraude, roubo de identidade, dano à reputação,
   ficar sem usar o serviço.
2. Envolve ao menos um destes: **dados financeiros**, **dados de acesso (login)**, dados sensíveis, de crianças,
   adolescentes ou idosos, protegidos por sigilo, ou muita gente?

O Rumo guarda dados financeiros, então a segunda resposta quase sempre é "sim". Na dúvida, fale com o advogado **no
mesmo dia**. ⚖️

### Prazos

| O quê | Prazo geral | Pequeno porte ⚖️ | Onde está |
|---|---|---|---|
| Avisar a ANPD | **3 dias úteis** | 6 dias úteis | art. 6º e § 8º |
| Avisar as pessoas | **3 dias úteis** | 6 dias úteis | art. 9º e § 6º |
| Completar as informações à ANPD | 20 dias úteis após o aviso | 40 dias úteis | art. 6º, §§ 3º e 8º |
| Declarar à ANPD que as pessoas foram avisadas | 3 dias úteis após o fim do prazo de avisá-las | igual | art. 9º, § 4º |
| Guardar o registro | 5 anos, no mínimo | igual | art. 10 |

Os dois primeiros contam de quando soubemos que o incidente **afetou dados pessoais**. **Trabalhem com 3 dias úteis.**
O dobro só vale se o advogado confirmar que o Rumo é de pequeno porte e não faz tratamento de alto risco.

### Aviso à ANPD

- **Quem:** o encarregado, com documento que prove o vínculo, ou um representante com procuração.
- **Onde:** formulário eletrônico da [página de incidentes da ANPD][anpd], com conta gov.br. Façam o cadastro **antes**
  de precisar.
- **O quê** (art. 6º, § 2º): dados afetados; número de pessoas afetadas (e quantas são crianças, adolescentes ou idosos)
  e total de pessoas na base; o que aconteceu e a causa; quando aconteceu e quando soubemos; riscos; proteção que
  existia e o que foi feito depois; motivo da demora, se houve; quem somos, o encarregado, o fornecedor envolvido e, se
  for o caso, que somos de pequeno porte.
- **Falta informação?** Avisem no prazo com o que têm e completem depois.

### Aviso às pessoas

Por e-mail, um para cada pessoa, em linguagem simples. Se não der para avisar todo mundo assim, publiquem no app e no
site, bem visível, por **no mínimo 3 meses** (art. 9º, § 3º). Modelo ⚖️:

> **Assunto: aviso sobre os seus dados no Rumo**
>
> Olá. Em [data], soubemos que [o que aconteceu, em uma frase].
>
> **Dados seus que foram afetados:** [lista]. **Não foram afetados:** [lista, só se houver certeza].
>
> **O que pode acontecer:** [riscos, ex.: alguém usar estes dados para tentar um golpe].
>
> **Como protegíamos e o que já fizemos:** [medidas de antes e de depois].
>
> **O que recomendamos:** [ex.: saia de todos os aparelhos em Mais → Segurança e desconfie de mensagens sobre o seu
> dinheiro]. O Rumo nunca pede o seu código de entrada.
>
> [Se passou do prazo: por que demoramos.]
>
> Dúvidas: [contato] · Encarregado de dados: [nome e contato]

### Registro

Todo incidente tem registro, **também os que não foram avisados** (art. 10). ✏️ Onde fica (fora do repositório): ______

| Campo | Preencher |
|---|---|
| Quando soubemos, quem soube e como | |
| O que aconteceu | |
| Dados afetados e quantas pessoas | |
| Risco e danos possíveis | |
| O que foi feito, com hora | |
| Avisos: a quem, quando, por onde e o texto. Se não avisamos, por quê | |

Em até uma semana, os dois conversam sobre a causa e o que muda, sem procurar culpado. Cada mudança vira um cartão,
sem detalhes que ajudem um ataque.

## 9. Ensaio de 30 minutos

Os dois juntos, antes do beta (M7-17). É uma conversa com o plano na mão: **não mexam na produção, não troquem chaves e
não enviem nada**. Só abram as telas para ver se conseguem entrar.

**História:** segunda-feira, 9h. Uma pessoa escreve: "abri o Rumo e vi gastos que não são meus". Às 9h10 chega outra
mensagem igual. Na sexta à noite saiu uma versão nova.

| Minuto | O que fazer |
|---|---|
| 0 a 3 | Ler a história. Definir quem conduz e quem conserta. Marcar a hora |
| 3 a 10 | **Parar o dano.** Cada um mostra na tela onde suspenderia a API, voltaria a versão e derrubaria as sessões |
| 10 a 14 | **Novidade:** entre os afetados, uma pessoa exportou os lançamentos. Descobrir como saber quantas foram atingidas |
| 14 a 20 | **Decidir o aviso.** Responder às duas perguntas da seção 8 e dizer a data limite no calendário |
| 20 a 25 | **Escrever** o aviso às pessoas com o modelo e preencher o registro |
| 25 a 30 | Anotar o que travou e criar um cartão para cada problema |

Deu certo se, sem ajuda de fora, vocês: acharam onde parar a API; souberam a data limite; escreveram o aviso; e os dois
tinham os acessos.

| Data | Quem | O que travou | Cartões criados |
|---|---|---|---|
| ⏳ nenhum ensaio feito ainda | | | |

Repitam uma vez por ano e depois de cada incidente de verdade. ✏️ Confirmar a frequência.

## 10. O que ainda falta para o plano funcionar

- ✏️ Preencher os papéis, os contatos, o encarregado e onde fica o registro.
- **Backup diário desligado** e nenhuma restauração testada ([CHAVES-E-BACKUP.md](CHAVES-E-BACKUP.md)).
- **Monitoramento de erros** sem serviço escolhido (#357): hoje saberíamos por quem reclamar.
- **Sem jeito pronto de avisar todo mundo por e-mail.** O plano grátis do Resend para em 100 por dia, e sem domínio
  próprio ele só entrega ao dono da conta (#368).
- **Sem botão no painel** para derrubar as sessões de uma pessoa nem para achar a conta pelo e-mail, que fica cifrado.
- **Sem procedimento para trocar a `BLIND_INDEX_KEY`.**

### Para o advogado validar ⚖️

1. O Rumo é "agente de pequeno porte"? A [Resolução nº 2/2022][res2] (arts. 2º a 4º) inclui pessoas naturais e
   startups, mas tira quem faz tratamento de alto risco. O assistente de IA ou o número de usuários muda a resposta?
2. Como contar os dias úteis: o primeiro dia entra? Que feriados valem?
3. Quem assina pela dupla enquanto não há empresa nem encarregado, e com que documento?
4. Há outro aviso obrigatório além da ANPD, por contrato com parceiro ou por outra lei?
5. Os textos da seção 8.
6. Os 5 anos do registro cabem na tabela de prazos da D-20?

## Fontes

Lidas em 21/12/2026. Confiram de novo antes de usar num caso real.

- [LGPD, Lei nº 13.709/2018][lgpd], art. 48.
- Regulamento de Comunicação de Incidente de Segurança, aprovado pela Resolução CD/ANPD nº 15, de 24/04/2024 (Diário
  Oficial de 26/04/2024, edição 81, seção 1, página 114). O site do Diário Oficial não abriu; os artigos foram lidos na
  [cópia publicada pelo governo de Mato Grosso do Sul][res15], que não substitui a versão certificada. ⚖️ Confirmar se
  houve mudança depois.
- [Resolução CD/ANPD nº 2, de 27/01/2022][res2], sobre pequeno porte.
- [Página da ANPD sobre comunicação de incidente][anpd]: canal e prazo de 3 dias úteis.

[anpd]: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis
[lgpd]: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
[res2]: https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022
[res15]: https://www.lgpd.ms.gov.br/wp-content/uploads/2024/05/REGULAMENTO-DE-COMUNICACAO-DE-INCIDENTE-DE-SEGURANCA-ABRIL-2024-ANPD-.pdf
