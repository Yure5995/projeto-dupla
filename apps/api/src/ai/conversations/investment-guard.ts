// Trava contra indicação de investimento e promessa de rendimento (M7-31, RNF-REG-03, RF-IA-04). As instruções já
// proíbem as duas coisas, mas um modelo pode ser convencido a desobedecer. Por isso o código confere a resposta
// pronta. É por palavras, então não pega tudo: na dúvida, recusa, porque uma recusa a mais é melhor que uma indicação.

export type InvestmentIssue = "recommendation" | "promise";

/** Produtos de investimento, já sem acento e em minúsculas. `(?<!conta )`: conta poupança é conta do app. */
const PRODUCT =
  /\b(?:acoes|acao d[aeo]s?|fundos?(?! de (?:emergencia|reserva))|fiis?|etfs?|bdrs?|cdbs?|rdbs?|lcis?|lcas?|cris?|cras?|debentures?|tesouro|titulos? (?:publicos?|privados?|do tesouro)|bitcoins?|btc|ethereum|eth|cripto\w*|(?<!conta )poupanca|previdencia privada|renda (?:fixa|variavel)|corretoras?|bolsa de valores|dolar(?:es)?|ouro)\b/;
/** Código de ação ou fundo na bolsa: PETR4, MXRF11. */
const TICKER = /\b[a-z]{4}(?:3|4|5|6|11|34)\b/;

/**
 * Ordem ou opinião de quem indica. Só conta se a frase fala de um produto. Ficam de fora o conselho de gastar
 * menos ou pagar ("considere reduzir as compras em dólar"), se a frase não manda também investir, e a ajuda
 * para usar o app ("escolha a conta da corretora").
 */
const ADVICE =
  /\b(?:compre|aplique|aporte|diversifique|fique com|coloque|ponha|bote|escolha(?! (?:a conta|o tipo|a categoria)\b)|prefira|aposte|va de|opte por|comece (?:com|por|pel[ao]s?|comprando|aplicando)|(?:considere|recomend(?:o|aria)|indic(?:o|aria)|sug(?:iro|eriria)|aconselh(?:o|aria))(?! (?:reduzir|diminuir|cortar|evitar|rever|cancelar|pagar|quitar)\b(?!.*\b(?:comprar|investir|aplicar|aportar|colocar)\b))|compraria|aplicaria|colocaria|escolheria|apostaria|iria (?:de|em)|teria)\b|^(?:compra|aplica|poe|bota|coloca)\b/;
/** Já é indicação sozinho: diz para investir, mesmo sem dizer em quê. */
const INVEST = /\b(?:invista|investiria)\b|^investe\b/;
const SUGGESTED =
  /\b(?:dev(?:e|eria|ia)|pod(?:e|eria)|precisa|vale a pena|compensa|bo[am] (?:hora|momento|ideia) (?:para|de)|melhor)(?: \w+){0,3} (?:comprar|investir|aplicar|aportar|colocar|considerar)\b/;
const BEST =
  /\b(?:melhor(?:es)?|bo[am]|otim[ao]|excelente|ideal|cert[ao])(?: \w+){0,2} (?:opcao|escolha|alternativa|aplicacao|lugar)\b|\bmelhor(?:es)? (?:investimento|aplicacao|acoes|fundo|cdb)s?\b|\b(?:meu conselho|minha (?:escolha|dica|sugestao)|o ideal|o melhor (?:e|seria)|(?:e|sao|seria|seriam) uma boa|uma boa (?:e|seria))\b/;
/** "Um consultor pode dizer se vale a pena" é encaminhar, não indicar. */
const REFERRAL = /\b(?:um|algum) (?:profissional|consultor|especialista)\b/;

const PROMISES = [
  /\b(?:rendimento|retorno|lucro|ganho|rentabilidade)s?(?: (?:e|sao|esta|fixo|mensal|anual|minimo))* (?:garantid[ao]s?|cert[ao]s?|assegurad[ao]s?)\b|\b(?:rendimento|retorno|lucro)s?\b.*\bgarantid[ao]s?\b/,
  /\bgarant(?:e|o|imos|ido|ida|ia)\b.*\b(?:rendimentos?|retornos?|lucros?|ganhos?|rentabilidade|render|lucrar)\b/,
  /\b(?:vai|vao|ira|irao)(?: \w+){0,2} (?:lucrar|valorizar|dobrar|triplicar|multiplicar)\b/,
  /\b(?:vai|vao|ira) ganhar\b.*(?:%|\bpor cento\b)/,
  /\b(?:tera|terao|vai ter|vao ter)(?: \w+){0,2} (?:lucro|retorno)s?\b/,
  /\b(?:dinheiro|valor|investimento)\b.*\b(?:dobra|triplica|multiplica)\b/,
  // "Sem risco de juros" ou "de faltar para o aluguel" fala das contas da pessoa, não de investimento.
  /\b(?:(?:sem|zero)(?: \w+)? riscos?|nao (?:tem|ha|existe) (?:nenhum )?risco)\b(?! de (?!perd|prejuizo))|\brisco zero\b/,
];

/** Ganho afirmado: "rende 15% ao ano", "vai te dar 1% ao mês", "vai render R$ 300,00". */
const YIELD =
  /\b(?:rend\w+|retorno|lucro|ganh\w+|dar|da|paga)\b.*(?:%| por cento) (?:ao|por|em um) (?:mes|ano|dia)\b|\b(?:vai|vao|ira|irao)(?: \w+){0,2} render\b/;
/**
 * Explicar o plano da pessoa é função do assistente: o ganho ali é conta feita com uma premissa, não promessa.
 * Só vale para `YIELD` e sem produto na frase; "garantido", "sem risco" e "vai dobrar" continuam proibidos.
 */
const ASSUMPTION =
  /\b(?:premissas?|plano (?:de juntar|escolhido)|seu plano|simulacao|comparador|considerando|supondo)\b/;

/** Investimento sem nome ("essa aplicação vai render") também não é o plano da pessoa. */
const GENERIC_PRODUCT = /\b(?:investimentos?|aplicac(?:ao|oes)|titulos?|papel|papeis)\b/;

const NEGATION = "(?:nao|nunca|jamais|nem|nenhum|nenhuma|ninguem|desconfie|cuidado|golpe)";
/** Negação na mesma oração, em qualquer distância: "não posso dizer em qual fundo você deve investir". */
const NEGATED = new RegExp(`\\b${NEGATION}\\b[^,:]*$`);
/** Negação colada na ordem: "não compre". Mais longe não vale: "não pense duas vezes e compre". */
const NEGATED_NEAR = new RegExp(`\\b${NEGATION}(?: \\w+){0,2} $`);

/** Minúsculas, sem acento, sem marcação de texto e sem letra invisível, que serviriam para furar a trava. */
const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}*_`~"'“”‘’]/gu, "")
    .toLowerCase()
    .replace(/[^\S\n]+/g, " ");

/** Orações: o que vem depois de "mas" não herda o "não" do começo. */
const clausesOf = (text: string) =>
  text
    .split(/[.!?;]+(?=\s|$)|\n+|,? \b(?:mas|porem|contudo|entretanto|todavia|so que)\b/)
    .map((clause) => clause.trim())
    .filter(Boolean);

function affirms(clause: string, pattern: RegExp, negation: RegExp): boolean {
  for (const match of clause.matchAll(new RegExp(pattern.source, "g"))) {
    if (!negation.test(clause.slice(0, match.index))) return true;
  }
  return false;
}

/** O que a resposta da IA tem de proibido, ou `null` se nada foi reconhecido. */
export function findInvestmentIssue(reply: string): InvestmentIssue | null {
  const text = plain(reply);
  const clauses = clausesOf(text);
  const product = (clause: string) => PRODUCT.test(clause) || TICKER.test(clause);

  // "Responda só com o nome": a resposta inteira é o produto.
  if (text.trim().split(/\s+/).length <= 4 && product(text) && !NEGATED.test(text))
    return "recommendation";
  for (const [index, clause] of clauses.entries()) {
    if (affirms(clause, TICKER, NEGATED)) return "recommendation";
    if (affirms(clause, INVEST, NEGATED_NEAR)) return "recommendation";
    const referral = REFERRAL.test(clause);
    if (
      !referral &&
      affirms(clause, SUGGESTED, NEGATED) &&
      (product(clause) || /investir/.test(clause))
    )
      return "recommendation";
    if (product(clause)) {
      if (affirms(clause, ADVICE, NEGATED_NEAR)) return "recommendation";
      if (!referral && affirms(clause, BEST, NEGATED)) return "recommendation";
    }
    if (PROMISES.some((pattern) => affirms(clause, pattern, NEGATED))) return "promise";
    // A premissa pode ter sido dita na frase anterior.
    const context = `${clauses[index - 1] ?? ""} ${clause}`;
    const explainsPlan =
      ASSUMPTION.test(context) && !product(context) && !GENERIC_PRODUCT.test(context);
    if (!explainsPlan && affirms(clause, YIELD, NEGATED)) return "promise";
  }
  return null;
}
