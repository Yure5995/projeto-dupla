import { authCopy } from "../auth/copy";
import { storedData } from "../legal/content";
import { partnerCopy } from "../partners/copy";
import { rightsCopy } from "../rights/copy";
import { securityCopy } from "../security/copy";

// Textos da página de ajuda (#412). Só entra o que o app já faz: ao mudar uma tela, confira a resposta dela.

export type HelpQuestion = {
  question: string;
  answer: string[];
  link?: { href: string; label: string };
};

/**
 * O e-mail de contato do Rumo, num lugar só. Enquanto for `null`, a página diz que o contato ainda não
 * existe e não mostra botão. Preencher quando houver domínio próprio (#368); nunca com e-mail pessoal.
 */
export const contactEmail: string | null = null;

const { devices, email } = securityCopy;

export const helpCopy = {
  title: "Ajuda",
  open: "Ver as dúvidas mais comuns",
  openFromLogin: "Precisa de ajuda para entrar?",
  intro:
    "As dúvidas mais comuns. Toque numa pergunta para ver a resposta. Não precisa entrar na conta.",
  safety: {
    heading: "Proteja a sua conta",
    text: "Nunca envie a ninguém uma senha, um código recebido por e-mail ou o número do cartão. O Rumo não pede nada disso por mensagem.",
  },
  groups: [
    {
      heading: "Entrar e segurança",
      questions: [
        {
          question: "O código não chegou. O que eu faço?",
          answer: [
            "Confira se o e-mail está certo e olhe a caixa de spam. O código tem 6 números e vale por 10 minutos.",
            `Depois de 1 minuto, toque em “${authCopy.resend}”. Só o código mais novo funciona.`,
            "Há um limite de códigos por dia. Se o app pedir para esperar, tente de novo mais tarde.",
          ],
          link: { href: "/entrar", label: "Ir para a tela de entrar" },
        },
        {
          question: "Como troco o e-mail da conta?",
          answer: [
            `Entre na conta, abra Mais, depois ${securityCopy.title}, e procure “${email.heading}”.`,
            "Enviamos um código para o e-mail atual e outro para o novo. Com os dois, a troca fica marcada para 24 horas depois, e você pode cancelar até lá.",
            "A troca precisa do e-mail atual. Sem acesso a ele, ainda não dá para trocar pelo app.",
          ],
          link: { href: "/seguranca", label: "Trocar o e-mail em Segurança" },
        },
        {
          question: "Como saio de todos os aparelhos?",
          answer: [
            `Entre na conta, abra Mais, depois ${securityCopy.title}, e toque em “${devices.signOutAll}”. O aparelho que você está usando também sai.`,
            "Perdeu um aparelho? Na mesma tela dá para sair só dele.",
          ],
          link: { href: "/seguranca", label: "Ver os aparelhos em Segurança" },
        },
      ],
    },
    {
      heading: "Seus dados",
      questions: [
        {
          question: "O que o Rumo guarda sobre mim?",
          answer: [
            "O seu e-mail, o que você preencher no perfil, os aparelhos conectados, os dados financeiros que você cadastrar e as conversas com o assistente. Não pedimos a senha do seu banco.",
            "A página de dados diz para que serve cada dado e por quanto tempo ele fica.",
          ],
          link: { href: "/meus-dados", label: storedData.title },
        },
        {
          question: "Como baixo os meus dados?",
          answer: [
            `Entre na conta, abra Mais, depois “${rightsCopy.open}”, e procure “${rightsCopy.exportHeading}”.`,
            "Escolha o formato do arquivo e peça um código, que chega no seu e-mail. Com ele, o arquivo sai na hora.",
          ],
          link: { href: "/direitos", label: "Baixar uma cópia dos dados" },
        },
        {
          question: "Como apago a minha conta?",
          answer: [
            `Entre na conta, abra Mais, depois “${rightsCopy.open}”, e procure “${rightsCopy.deleteHeading}”. Pedimos um código no seu e-mail para confirmar.`,
            "A conta é apagada 24 horas depois, e você pode desistir até lá. Quer uma cópia dos dados? Baixe antes.",
            "Depois disso, ficam só os registros de segurança. O que um parceiro já recebeu por e-mail não é apagado por nós.",
          ],
          link: { href: "/direitos", label: "Apagar a conta" },
        },
      ],
    },
    {
      heading: "Planos e parceiros",
      questions: [
        {
          question: "Qual é a diferença entre simulação e oferta?",
          answer: [
            "O que você vê em Planejar é uma simulação: uma conta feita com os seus números e com as taxas que aparecem na tela. Ela ajuda a comparar, mas não garante o preço nem a aprovação.",
            "Oferta é a proposta que o parceiro faz depois de analisar o seu pedido. Os valores podem mudar. Leia o contrato antes de fechar.",
          ],
          link: { href: "/planejar", label: "Ir para Planejar" },
        },
        {
          question: "O Rumo ganha comissão dos parceiros?",
          answer: [
            "Sim, se você fechar com um parceiro. O valor aparece em cada opção, antes de você escolher. Se você juntar e comprar à vista, o Rumo não recebe nada.",
            "A comissão nunca muda a ordem: as opções vão do menor custo total para o maior.",
          ],
        },
        {
          question: "Um parceiro pode receber os meus dados?",
          answer: [
            "Só se você autorizar. Antes de enviar, a tela mostra o que vai para o parceiro.",
            "Você pode revogar depois. Isso impede novos envios, mas não apaga o e-mail que o parceiro já recebeu.",
          ],
          link: { href: "/encaminhamentos", label: partnerCopy.listTitle },
        },
      ],
    },
  ] satisfies { heading: string; questions: HelpQuestion[] }[],
  contact: {
    heading: "Falar com o Rumo",
    pending: "O nosso e-mail de contato ainda não está pronto. Quando estiver, ele aparece aqui.",
    intro: "Não achou a resposta? Escreva para nós:",
  },
} as const;
