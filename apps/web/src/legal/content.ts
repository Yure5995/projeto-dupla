// Textos legais do Rumo Adulto (M0-11: RF-CON-05, RF-CON-06, RNF-SEG-06, RNF-SEG-37).
// Ao mudar um texto, troque a versão dele: a API grava a versão aceita em `consents.document_version`.

export type LegalSection = { heading: string; paragraphs?: string[]; items?: string[] };
export type LegalDocument = {
  title: string;
  version: string;
  summary: string;
  sections: LegalSection[];
};

export const legalVersions = {
  terms: "2026-12-15",
  privacy: "2026-12-18.2",
} as const;

export const legalCopy = {
  draft:
    "Rascunho para revisão. O texto final será revisado antes do lançamento e pode mudar. Quando mudar, avisaremos e pediremos um novo aceite.",
  version: "Versão",
  backToSignup: "Voltar ao cadastro",
  related: "Documentos relacionados",
  links: [
    { href: "/termos", label: "Termos de uso" },
    { href: "/privacidade", label: "Política de privacidade" },
    { href: "/meus-dados", label: "Que dados guardamos" },
  ],
};

export const terms: LegalDocument = {
  title: "Termos de uso",
  version: legalVersions.terms,
  summary:
    "Estas são as regras para usar o Rumo Adulto. Ao criar sua conta, você declara que leu e concorda com elas.",
  sections: [
    {
      heading: "Quem pode usar",
      paragraphs: [
        "O Rumo Adulto é para pessoas com 18 anos ou mais. Ao criar a conta, você declara ter essa idade.",
        "A conta é pessoal. Não compartilhe o acesso nem os códigos de entrada com outras pessoas.",
      ],
    },
    {
      heading: "O que o Rumo faz",
      paragraphs: [
        "O Rumo ajuda a organizar suas contas, acompanhar o que entra e sai e planejar compras. Os números vêm do que você mesmo cadastra.",
        "O Rumo não é banco, não guarda seu dinheiro e não faz pagamentos ou transferências.",
      ],
    },
    {
      heading: "Simulações e sugestões",
      paragraphs: [
        "Planos, simulações e respostas do assistente são estimativas para ajudar na sua decisão. Eles não são recomendação de investimento nem garantia de resultado. A decisão final é sempre sua.",
        "Quando você conversar com o assistente, saberá que está falando com uma inteligência artificial.",
      ],
    },
    {
      heading: "Seus compromissos",
      items: [
        "Informar um e-mail que seja seu.",
        "Não tentar acessar contas de outras pessoas nem atrapalhar o funcionamento do serviço.",
        "Cadastrar só dados seus ou que você tenha direito de usar.",
      ],
    },
    {
      heading: "Encerrar a conta",
      paragraphs: [
        "Você pode sair do Rumo quando quiser. A opção de apagar a conta e todos os dados fica na aba Mais assim que estiver disponível.",
        "Podemos suspender uma conta usada para fraude ou para atacar o serviço.",
      ],
    },
    {
      heading: "Mudanças nestes termos",
      paragraphs: [
        "Cada versão tem uma data. Se mudarmos algo importante, avisaremos no app e pediremos que você aceite a nova versão para continuar.",
      ],
    },
  ],
};

export const privacy: LegalDocument = {
  title: "Política de privacidade",
  version: legalVersions.privacy,
  summary:
    "Aqui explicamos, em linguagem simples, como tratamos seus dados pessoais, seguindo a Lei Geral de Proteção de Dados (LGPD).",
  sections: [
    {
      heading: "O que coletamos",
      paragraphs: [
        "Só o necessário para o app funcionar: seu e-mail, seu CPF, seu nome e sua cidade (opcionais, se você informar no perfil), os registros de aceite destes documentos, os aparelhos conectados à sua conta e os dados financeiros que você mesmo cadastrar. A lista completa está na página Que dados guardamos.",
      ],
    },
    {
      heading: "Para que usamos",
      items: [
        "Entrar na sua conta e manter você conectado com segurança.",
        "Manter uma conta por pessoa, com o CPF.",
        "Mostrar seu nome e sua cidade no seu perfil.",
        "Calcular saldos, resumos e planos a partir do que você cadastrou.",
        "Avisar sobre segurança, como uma entrada em um aparelho novo.",
        "Entender o uso do app com métricas que não identificam você.",
      ],
    },
    {
      heading: "Como protegemos",
      paragraphs: [
        "Seu e-mail e seu CPF ficam cifrados no banco de dados, e o CPF aparece na tela só em parte. Os códigos de entrada são guardados só em forma de resumo e valem por 10 minutos. Os acessos usam conexão segura (HTTPS).",
      ],
    },
    {
      heading: "Com quem compartilhamos",
      paragraphs: [
        "Não vendemos seus dados. Usamos empresas que hospedam o app, enviam e-mails e armazenam o banco de dados, sempre só com o mínimo necessário para o serviço.",
        "Qualquer envio a um parceiro só acontece com o seu consentimento, separado e que você pode revogar. Isso vale também para o CPF.",
        "Seu CPF nunca é enviado ao assistente de inteligência artificial.",
      ],
    },
    {
      heading: "Seus direitos",
      items: [
        "Saber quais dados guardamos e para quê.",
        "Corrigir dados incorretos.",
        "Baixar uma cópia dos seus dados.",
        "Apagar a conta e todos os dados.",
        "Revogar consentimentos opcionais a qualquer momento.",
      ],
    },
    {
      heading: "Por quanto tempo guardamos",
      paragraphs: [
        "Guardamos seus dados enquanto a conta existir. Depois de apagar a conta, mantemos apenas o que a lei exigir, como registros de segurança, pelo prazo mínimo obrigatório.",
      ],
    },
  ],
};

export const storedData = {
  title: "Que dados guardamos",
  summary:
    "Esta é a lista do que fica guardado sobre você no Rumo Adulto, para que serve e por quanto tempo.",
  items: [
    {
      name: "E-mail",
      purpose: "Entrar na conta e receber avisos de segurança.",
      detail: "Fica cifrado. Para encontrar sua conta usamos um resumo que não revela o endereço.",
      retention: "Enquanto a conta existir.",
    },
    {
      name: "CPF",
      purpose:
        "Manter uma conta por pessoa e, só se você autorizar, encaminhar um pedido seu a um parceiro.",
      detail:
        "Fica cifrado e aparece na tela só em parte. Para saber se já há conta com ele, usamos um resumo feito com uma chave secreta.",
      retention: "Enquanto a conta existir.",
    },
    {
      name: "Nome e cidade",
      purpose: "Mostrar no seu perfil.",
      detail: "Os dois são opcionais. Você vê, muda e apaga na aba Mais, em Seu perfil.",
      retention: "Enquanto a conta existir ou até você apagar.",
    },
    {
      name: "Preferências de lembrete",
      purpose: "Mandar os lembretes de conta a vencer e de aporte da meta só se você quiser.",
      detail:
        "Se cada lembrete está ligado, por onde chega e a partir de que horas. Se o último envio de um lembrete falhou, só a hora da falha, que some no próximo envio que der certo. Você muda na aba Mais, em Lembretes.",
      retention: "Enquanto a conta existir.",
    },
    {
      name: "Aceites dos termos e da privacidade",
      purpose: "Comprovar qual versão você aceitou e quando, e a declaração de 18 anos.",
      detail: "Guardamos o tipo do aceite, a versão do texto e a data.",
      retention: "Enquanto a conta existir. Revogar não apaga o histórico, só registra a data.",
    },
    {
      name: "Aparelhos conectados",
      purpose: "Mostrar onde sua conta está aberta e permitir encerrar um acesso.",
      detail: "Por exemplo: Chrome no Windows, quando entrou e o último uso.",
      retention: "Até você sair ou a sessão vencer.",
    },
    {
      name: "Códigos de entrada",
      purpose: "Confirmar que o e-mail é seu.",
      detail:
        "Só um resumo do código e, enquanto você cria a conta, do passe que guarda o seu lugar. Do seu endereço de internet guardamos só um resumo, para limitar tentativas.",
      retention: "O código vale 10 minutos. O passe do cadastro vale até 24 horas.",
    },
    {
      name: "Pedido de troca de e-mail",
      purpose:
        "Trocar o e-mail da conta com segurança, com 24 horas de espera e aviso nos dois endereços.",
      detail:
        "O e-mail novo fica cifrado. Dos dois códigos de confirmação, guardamos só um resumo.",
      retention: "Enquanto a conta existir.",
    },
    {
      name: "Métricas de uso",
      purpose: "Saber quais partes do app ajudam mais.",
      detail: "Eventos sem nome, sem e-mail e sem ligação com a sua conta.",
      retention: "Pelo tempo necessário para as análises.",
    },
    {
      name: "Dados financeiros que você cadastrar",
      purpose: "Calcular saldo, resumo do mês e planos de compra.",
      detail: "Contas, lançamentos e metas que você digitar. Não pedimos a senha do seu banco.",
      retention: "Enquanto a conta existir ou até você apagar.",
    },
    {
      name: "Pedidos a parceiros",
      purpose: "Mandar o seu pedido de contato e mostrar quem recebeu os seus dados.",
      detail:
        "Só existe se você pedir. Guardamos a sua autorização e, cifrado, o que foi enviado: nome, e-mail e valor da meta, e renda e dívidas se você marcar. O CPF não vai.",
      retention:
        "Enquanto a conta existir. Revogar não apaga o registro nem o e-mail que o parceiro já recebeu.",
    },
  ],
  labels: { purpose: "Para quê", detail: "Como", retention: "Por quanto tempo" },
};
