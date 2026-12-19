// Metas da D-16 (seção 8 do REQUISITOS), em fração. Mudar uma meta pede uma linha nova no docs/DECISOES.md.

/** Uma taxa só aparece quando a base tem pelo menos 30 pessoas (D-16). */
export const MIN_PEOPLE = 30;

export const TARGETS = {
  /** 60% dos cadastrados concluem o diagnóstico em 7 dias. */
  diagnosisIn7Days: 0.6,
  /** 25% da turma ativos na semana 4. */
  activeInWeek4: 0.25,
  /** 25% de quem escolheu um plano muda de caminho. */
  pathChange: 0.25,
  /** 2% dos planos viram contrato. */
  contractsPerPlan: 0.02,
  /** 0,5% dos ativos no mês contratam. */
  contractsPerActive: 0.005,
  /** 5% dos ativos no mês clicam no Premium. */
  premiumClicks: 0.05,
} as const;
