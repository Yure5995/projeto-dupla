// Textos do preço em horas de trabalho (RF-IDE-60).
const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

export const workPriceCopy = {
  title: "Quanto custa em horas de trabalho",
  intro: "Veja quanto tempo do seu trabalho uma compra leva.",
  price: "Preço da compra (R$)",
  income: "Quanto você recebe por mês (R$)",
  incomeFilled: "É a sua renda média no Rumo. Pode trocar.",
  incomeEmpty: "Use o que cai na conta, já com os descontos.",
  hoursPerDay: "Horas de trabalho por dia",
  daysPerWeek: "Dias de trabalho por semana",
  submit: "Ver em horas",
  badPrice: "Informe o preço em reais, como 350,00.",
  badIncome: "Informe quanto você recebe por mês, como 2.500,00.",
  badHours: "Informe de 1 a 24 horas por dia, sem quebrados.",
  badDays: "Informe de 1 a 7 dias por semana.",
  cost: (time: string) => `Custa ${time} do seu trabalho.`,
  hourly: (value: string) => `Sua hora vale ${value}.`,
  days: (value: number) => count(value, "dia", "dias"),
  hours: (value: number) => count(value, "hora", "horas"),
  minutes: (value: number) => count(value, "minuto", "minutos"),
  and: " e ",
  lessThanAMinute: "menos de 1 minuto",
};
