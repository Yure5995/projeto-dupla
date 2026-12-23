# Relatório de impacto (RIPD) e operadores

O que pode dar errado para a pessoa quando o Rumo cuida dos dados dela, o que já protege e o que falta (RNF-SEG-32,
tarefa M4-14).

> **Rascunho. Ainda não vale e não é parecer jurídico.** Falta o acordo dos dois e a revisão do advogado (⚖️).
> ✏️ = só Yure e Oman decidem. ⏳ = ainda não existe ou falta confirmar. O repositório é público: contatos, contas e
> falhas ainda abertas ficam **fora daqui**.

Retrato de 22/12/2026, antes do beta. A lista completa de dados, tabela por tabela, fica no
[MAPA-DE-DADOS.md](MAPA-DE-DADOS.md); aqui está só o resumo.

## 1. Resumo

- O Rumo guarda a vida financeira de quem usa. Se isso vazar, a pessoa pode sofrer golpe, constrangimento ou prejuízo.
- O básico já protege: cada pessoa só vê o que é dela, o e-mail e os textos mais delicados ficam cifrados e o acesso é
  por código, sem senha para vazar.
- **O que mais pesa hoje e ainda está aberto:**
  1. os dados vão para fora do Brasil, e falta confirmar em que regra da LGPD isso se apoia (seção 7);
  2. falta conferir o plano contratado na Vercel, porque o contrato de dados dela não cobre o plano grátis (seção 6);
  3. a cópia diária do banco e o aviso de erros ainda não estão ligados;
  4. falta quem responda oficialmente pelos dados e os prazos para apagar cada um (#196).
- **Proposta:** não abrir o beta para pessoas reais antes de fechar a lista da seção 9.

## 2. Por que fazer este relatório

A ANPD recomenda o relatório quando o uso dos dados pode trazer alto risco para a pessoa, de preferência **antes** de
começar ([perguntas e respostas da ANPD][anpd-ripd]). No Rumo pesam três pontos:

- são dados financeiros, que podem afetar bastante a vida da pessoa se vazarem;
- haverá um assistente de IA, que é tecnologia nova;
- qualquer adulto pode usar, inclusive pessoas idosas, que a regra trata com mais cuidado.

⚖️ Confirmar se isso já conta como "alto risco" e se muda o tratamento de "pequeno porte" (Resolução nº 2/2022).

## 3. Quem é quem

| Papel | Quem |
|---|---|
| Controlador (decide sobre os dados e responde por eles) | Rumo. ⚖️ Quem assina enquanto não há empresa aberta |
| Encarregado de dados | ______ (em branco até a resposta do advogado, #196) |
| Contato para a pessoa pedir seus direitos | ⏳ endereço próprio, depende do domínio (#368) |
| Operadores (tratam os dados por nossa conta) | Os fornecedores da seção 6 |
| Parceiros (recebem o pedido da pessoa) | ⏳ Só fictícios até haver contrato. ⚖️ Provavelmente decidem sozinhos sobre o que recebem, então seriam controladores, não operadores |
| Quem foi ouvido neste relatório | Ninguém ainda. ✏️ Oman, advogado, encarregado e, se der, algumas pessoas do teste |

**De quem são os dados:** pessoas com 18 anos ou mais que criam a conta. Às vezes aparecem **outras pessoas**, quando
alguém escreve um nome na descrição de um gasto. **Quantas:** ✏️ ______ no beta.

## 4. Que dados tratamos e por quê

Os dados vêm da própria pessoa: ela digita ou importa o extrato. O Rumo não se conecta ao banco dela e não pede a senha.

| Dados | Para quê | Base legal (⚖️ proposta) | Por quanto tempo |
|---|---|---|---|
| E-mail; nome e cidade, se ela quiser | Entrar, avisar e mostrar o perfil | Contrato | Enquanto a conta existir |
| Código de entrada, aparelhos conectados e um resumo do IP, nunca o IP | Entrar sem senha e segurar tentativas | Contrato e legítimo interesse | O código vale 10 minutos; o passe do cadastro, até 24 horas. ⏳ Limpeza das linhas antigas |
| Contas, cartões, lançamentos, orçamento, dívidas, metas e plano | Mostrar o mês e planejar compras | Contrato | Enquanto a conta existir |
| Conversas com o assistente | Continuar a conversa | Contrato | ⏳ 90 dias (proposta) |
| Pedido a um parceiro: nome, e-mail e valor da meta; renda e dívidas só se ela marcar | Encaminhar o pedido | **Consentimento**, um por parceiro | Enquanto a conta existir |
| Aceites, com data e versão do texto | Provar o que foi aceito | Obrigação legal | ⚖️ Prazo depois da exclusão |
| Registro de segurança, sem e-mail, IP nem valores | Investigar problemas | Legítimo interesse e obrigação legal | No mínimo 6 meses |
| Métricas de uso | Saber o que ajuda | Legítimo interesse | ⏳ Os eventos não têm ligação com a pessoa. Os marcos, que têm, somem com o período ou com a conta |
| CPF (🔄 #303, em revisão) | Uma conta por pessoa e, só com autorização, o parceiro | Contrato e consentimento ⚖️ | Enquanto a conta existir |

**Do começo ao fim:** a pessoa cadastra → a web (Vercel) repassa → a API (Render) confere e calcula → o banco (Neon)
guarda. O e-mail sai pela Resend. Ao apagar a conta (🔄 #277, em revisão), os dados somem 24 horas depois do pedido.
Fica o registro de segurança e, num espaço dividido, os lançamentos continuam com as outras pessoas, sem o nome dela. ⏳ As cópias do banco, quando ligadas, vencem em 30 dias.

**Dado sensível.** O Rumo não pede nenhum. Mas um lançamento pode revelar saúde ("psicóloga"), religião ("dízimo") ou
sindicato, e a LGPD aplica a mesma regra quando o dado **revela** algo sensível e pode causar dano (art. 11, § 1º).
⚖️ Confirmar o que isso exige: aviso na tela, consentimento ou só proteção maior.

**Decisão automática.** O Índice Rumo e o comparador só informam. Não negam serviço, não dão crédito e não vão para
parceiros. Se isso mudar, a pessoa pode pedir revisão (art. 20) e este relatório precisa ser refeito.

### É mesmo necessário?

| Pergunta | Hoje |
|---|---|
| Dá para pedir menos? | Nome e cidade são opcionais, o arquivo do extrato não é guardado e o parceiro recebe só o que a pessoa vê e marca |
| O CPF é preciso? | ⚖️ Yure e Oman decidiram pedir no cadastro. Confirmar se cabe pedir a todos ou só a quem for a um parceiro |
| A pessoa entende? | Há política e "Que dados guardamos" em linguagem simples. ⏳ Falta citar os fornecedores e a ida dos dados para fora do Brasil |
| A pessoa controla? | Vê, corrige e revoga. 🔄 Baixar a cópia e apagar a conta chegam com #277 e #301 |

## 5. Riscos para a pessoa

Como medimos: **chance** (baixa, média, alta) e **dano** para a pessoa (baixo, médio, alto), já contando com o que
protege hoje. É uma avaliação inicial nossa, para os dois e o advogado ajustarem.

| # | O que pode acontecer | Chance | Dano | O que já protege | O que falta | Responsável |
|---|---|---|---|---|---|---|
| 1 | Outra pessoa ver as finanças dela | Baixa | Alto | A API confere o dono em cada pedido, com testes; só a API fala com o banco, com permissão mínima | Ensaio do plano de incidente (#241) | Os dois |
| 2 | Alguém entrar na conta dela | Média | Alto | Código de uso único com limite de tentativas; aviso de aparelho novo; "sair de todos"; troca de e-mail só vale depois de 24 h | A entrada depende do e-mail: orientar a pessoa a proteger o dela | Oman |
| 3 | O banco ou um fornecedor vazar | Baixa | Alto | E-mail, observações, conversas e pedidos a parceiros cifrados, com a chave fora do banco | Valores e descrições dependem do controle de acesso: decidir se basta ✏️; contratos da seção 6 | Yure |
| 4 | Os dados se perderem ou ficarem fora do ar | Média | Médio | Lixeira para lançamentos; rotina de cópia cifrada já escrita | Ligar a cópia diária e testar a volta; escolher o aviso de erros (#357) | Yure |
| 5 | Um gasto revelar saúde, religião ou o nome de outra pessoa | Média | Alto | Observações cifradas; descrições não vão para a IA, para parceiros nem para o registro de erros | Aviso na tela para não escrever dados de outras pessoas ✏️; resposta do advogado (seção 4) | Os dois |
| 6 | Guardarmos dados além do necessário | Alta | Médio | Prazos propostos e aceitos pelos dois (#196) | Conferência do advogado e ligar a limpeza (🔄 #315); prazo para o que ainda não tem | Yure |
| 7 | Um parceiro usar os dados para outra coisa | Média | Alto | Prévia do que será enviado, item por item; revogar; "quem recebeu meus dados" | Contrato que limite o uso e obrigue a apagar. Revogar não desfaz o e-mail já enviado (#190) | Os dois |
| 8 | Os dados irem para fora do Brasil sem a garantia que a lei pede | Alta | Médio | Conexão cifrada e poucos fornecedores | Definir a regra e dizer isso à pessoa (seção 7) | Os dois |
| 9 | O assistente revelar dado pessoal ou errar um número | Baixa (desligado) | Médio | Filtro que troca nome, e-mail, telefone, CPF e conta por marcadores; números só do motor; gravar exige confirmação | O filtro não reconhece tudo o que alguém pode escrever: avisar na tela. Rodar a avaliação antes de ligar (#232) | Oman |
| 10 | Ela decidir mal por confiar numa simulação ou na ordem das opções | Média | Alto | Textos dizem que é estimativa; o assistente não recomenda investimento; comissão mostrada | Advogado revisar o comparador e a comissão (#190) | Os dois |
| 11 | Alguém da equipe ver mais do que precisa | Baixa | Alto | Painel com segundo fator, sessão curta, dados mascarados e registro de quem abriu | Combinar por escrito quem acessa o banco e quando ✏️ | Os dois |
| 12 | Quem usa o mesmo aparelho ver os dados dela | Média | Médio | A cópia para usar sem internet é apagada ao sair | Lembrar a pessoa de sair em aparelho dividido ✏️ | Oman |
| 13 | Ela não conseguir baixar, corrigir ou apagar os dados | Média | Médio | Corrigir já funciona; o resto está pronto e em revisão (#277, #301) | Publicar o contato e combinar em quanto tempo respondemos ✏️ | Yure |
| 14 | O CPF ser usado em golpe, se vazar | Baixa | Alto | 🔄 No #303: cifrado, mascarado na tela e fora de registros, e-mails e IA | Resposta do advogado sobre pedir a todos | Yure |

**Se algo acontecer:** seguir o [PLANO-DE-INCIDENTE.md](PLANO-DE-INCIDENTE.md).

## 6. Operadores

Só entrou aqui o que está na página oficial de cada um, lida em 22/12/2026. "Contrato de dados" é o texto que diz o que o
fornecedor pode fazer com os dados. Existir na página **não prova** que vale para a nossa conta: isso se confere no painel.

| Fornecedor | O que recebe | Onde | Contrato de dados | ⏳ Falta confirmar |
|---|---|---|---|---|
| **Vercel** (web) | Tudo o que passa entre a pessoa e a API | Projeto novo roda em Washington, EUA ([regiões][vercel-reg]); o nosso arquivo não muda isso | [Existe][vercel-dpa], para os planos **Pro e Enterprise** | **O plano.** Ver o aviso abaixo |
| **Render** (API) | Tudo o que a API trata, em memória, e os registros técnicos | Virgínia, EUA (`render.yaml`). Não há opção no Brasil ([regiões][render-reg]) | [Existe][render-dpa] e faz parte dos [termos][render-tos] | Por quanto tempo guarda os registros |
| **Neon**, da Databricks (banco) | O banco inteiro | ⏳ Tem São Paulo entre as opções, mas a região **não muda** depois de criar o projeto ([regiões][neon-reg]) | [Os termos][neon-dpa] citam um contrato de dados | A região do banco de produção, a versão do contrato e se ele cobre o nosso plano |
| **Resend** (e-mail) | E-mail da pessoa e o texto; no pedido ao parceiro, os dados que ela autorizou | **Guarda nos EUA**, mesmo com envio por São Paulo ([regiões][resend-reg]) | [Existe][resend-dpa] e faz parte dos [termos][resend-tos]. Apaga até 90 dias depois de encerrar a conta | Por quanto tempo guarda o texto de cada e-mail |
| **GitHub** (código e cópia do banco) | Só código. ⏳ Com a cópia ligada, o banco passa por ele e sai cifrado | ⏳ | ⏳ A página não abriu na leitura | Contrato e região, antes de ligar a cópia |
| ⏳ **Guarda da cópia do banco** | O banco cifrado, sem a chave | ⏳ Serviço não escolhido ([passos](CHAVES-E-BACKUP.md)) | ⏳ | Tudo |
| ⏳ **Monitoramento de erros** | Só o tipo e o lugar do erro, já filtrados | ⏳ Serviço não escolhido (#357) | ⏳ | Tudo |
| ⏳ **Amazon Bedrock** (IA, **desligada**) | A mensagem filtrada e os números do motor | Virgínia, EUA (proposta da D-18) | [Já vem nos termos][aws-termos]; a AWS diz que atende à LGPD ([página][aws-lgpd]) | No console: se o modelo escolhido aceita o modo `none`, em que nada fica guardado, salvo conteúdo sinalizado como abuso sexual infantil ([retenção][aws-ret]) |
| ⏳ **Amazon Transcribe** (áudio) | Só o áudio do WhatsApp, apagado depois | Virgínia, EUA (proposta) | O mesmo da AWS | Só se o WhatsApp entrar (D-04, #189) |
| ⏳ **Meta** (WhatsApp) | Número, mensagens e áudio | ⏳ Pode usar outros países, inclusive os EUA | [Existe][meta-dpt], e a Meta atua como operadora no que ele cobre | Só se o WhatsApp entrar: a parte que vale para o Brasil |

> ⚠️ **Vercel, plano grátis (Hobby).** Pelos [termos][vercel-tos], ele é só para uso pessoal ou não comercial e deixa a
> Vercel usar o conteúdo enviado para treinar IA, a não ser que isso seja desligado na conta. E o contrato de dados fala
> dos planos Pro e Enterprise. **Antes de ter pessoas reais:** conferir o plano e essa opção. ⚖️ Confirmar se
> "conteúdo" inclui os dados de quem usa o app.

A AWS e a Meta só entram na política de privacidade quando forem ligadas (M5-14).

## 7. Dados fora do Brasil

Hoje a web, a API e o e-mail ficam nos Estados Unidos. O banco depende da região escolhida.

- A LGPD só permite isso em alguns casos (art. 33). Um deles é o país ter proteção reconhecida. Até a leitura, a ANPD só
  reconheceu a **União Europeia**, e nenhum modelo de contrato estrangeiro como equivalente ao brasileiro
  ([página da ANPD][anpd-ti]).
- Outro caminho são as **cláusulas-padrão da ANPD**, usadas sem mudar o texto. Nos contratos que lemos da Vercel, da
  Render e da Resend, e na [versão de 2023][dbx-dpa] do contrato da Databricks, não encontramos menção ao Brasil nem à
  LGPD.
- ⚖️ **Perguntas:** o caso de "necessário para o contrato com a pessoa" (art. 33, IX) basta para nós? Se não, como pôr as
  cláusulas da ANPD num serviço contratado pela internet?
- Em qualquer caso, a pessoa precisa saber com clareza. ⏳ A política ainda não diz que os dados saem do país.
- ✏️ **Trocar de região é mais fácil agora, antes dos dados reais.** Há duas ideias para levar ao advogado: a API em
  Frankfurt, que a Render oferece e fica na União Europeia, ou só o banco em São Paulo. Nenhuma resolve sozinha: a web e
  o e-mail continuam passando pelos EUA, e banco e API longe um do outro deixam o app mais lento.

## 8. Quando refazer este relatório

Antes de: ligar a IA; ligar o WhatsApp; mandar dados a um parceiro de verdade; pedir o CPF; aceitar foto ou comprovante;
trocar de fornecedor; usar os dados para outra finalidade. Também depois de um incidente e, no mínimo, ✏️ uma vez por ano.

## 9. O que falta antes do beta

| Item | Quem | Onde |
|---|---|---|
| Conferir plano, região e contrato de cada fornecedor no painel | Yure e Oman | seção 6 |
| Definir a regra para os dados fora do Brasil e avisar na política | Advogado e os dois | seção 7, #229 |
| Encarregado e contato publicado | Advogado e os dois | #196, #368 |
| Prazos conferidos e limpeza ligada | Advogado e Yure | #196, #315 |
| Baixar e apagar os dados funcionando | Yure | #277, #301 |
| Cópia diária ligada e volta testada | Yure | [CHAVES-E-BACKUP.md](CHAVES-E-BACKUP.md) |
| Aviso de erros escolhido | Os dois | #357 |
| Ensaio do plano de incidente | Os dois | #241 |
| Contrato com parceiro antes do primeiro envio real | Advogado e os dois | #190 |

### Para o advogado ⚖️

1. O Rumo faz tratamento de "alto risco"? É de pequeno porte?
2. As bases legais da seção 4 estão certas, principalmente legítimo interesse e CPF?
3. O que fazer com lançamentos que revelam dado sensível?
4. Qual regra usar para os dados fora do Brasil (seção 7)?
5. Os parceiros são controladores? O que o contrato precisa ter?
6. Por quanto tempo guardar os aceites e o registro de segurança depois que a conta é apagada?
7. Este relatório pode ficar público como está?

### Aprovação

| Quem | Data | Parecer |
|---|---|---|
| Yure | | |
| Oman | | |
| Encarregado | | |
| Advogado | | |

## Fontes

Lidas em 22/12/2026. Contratos mudam: confiram de novo antes de assinar ou publicar. O texto da Resolução CD/ANPD nº
19/2024 (dados fora do Brasil) não abriu no Diário Oficial; usamos a página da ANPD que a explica.

- [LGPD, Lei nº 13.709/2018][lgpd]: arts. 5º, 7º, 9º, 11, 20, 33, 38, 39, 41 e 46.
- [ANPD, perguntas e respostas sobre o RIPD][anpd-ripd]: de onde saíram os itens deste relatório.
- [ANPD, transferência internacional de dados][anpd-ti].
- Páginas dos fornecedores: nos links da seção 6.

[lgpd]: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
[anpd-ripd]: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/relatorio-de-impacto-a-protecao-de-dados-pessoais-ripd
[anpd-ti]: https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados
[vercel-reg]: https://vercel.com/docs/functions/configuring-functions/region
[vercel-dpa]: https://vercel.com/legal/dpa
[vercel-tos]: https://vercel.com/legal/terms
[render-reg]: https://render.com/docs/regions
[render-dpa]: https://render.com/dpa
[render-tos]: https://render.com/terms
[neon-reg]: https://neon.com/docs/introduction/regions
[neon-dpa]: https://neon.com/platform-terms
[dbx-dpa]: https://www.databricks.com/sites/default/files/legal/dpa-20230721.pdf
[resend-reg]: https://resend.com/docs/dashboard/domains/regions
[resend-dpa]: https://resend.com/legal/dpa
[resend-tos]: https://resend.com/legal/terms-of-service
[aws-termos]: https://aws.amazon.com/service-terms/
[aws-lgpd]: https://aws.amazon.com/compliance/brazil-data-privacy/
[aws-ret]: https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html
[meta-dpt]: https://www.whatsapp.com/legal/business-data-processing-terms
