import { z } from "zod";
import { civilDateSchema, moneyCentsSchema } from "./primitives.js";

// Lançamentos vistos pelo motor (RNF-DAD-01). Todo lançamento é feito de movimentos:
// "conta X, mais ou menos tanto". O saldo é sempre a soma dos movimentos (RNF-DAD-03).
export const entryKindSchema = z.enum([
  // Saldo inicial da conta (RF-CTA-01).
  "opening",
  "income",
  "expense",
  // Entre contas próprias: dois movimentos que somam zero, não é gasto nem entrada (RF-CTA-03).
  "transfer",
  // Correção para o app bater com o banco, registrada como tipo próprio (RF-CTA-04).
  "adjustment",
]);

export const movementSchema = z.strictObject({
  accountId: z.string().min(1),
  amount: moneyCentsSchema.refine((amount) => amount !== 0, "O movimento não pode ser zero."),
});

export const entrySchema = z
  .strictObject({
    kind: entryKindSchema,
    date: civilDateSchema,
    // Pago (true) ou a pagar (false). Só o que foi pago entra no saldo.
    paid: z.boolean(),
    movements: z.array(movementSchema).min(1).max(2),
  })
  .superRefine((entry, context) => {
    const [first, second] = entry.movements;
    const problem = (message: string) =>
      context.addIssue({ code: "custom", message, path: ["movements"] });

    if (entry.kind === "transfer") {
      if (!first || !second) return problem("A transferência tem dois movimentos.");
      if (first.accountId === second.accountId)
        problem("A transferência precisa de duas contas diferentes.");
      if (first.amount + second.amount !== 0) problem("Os dois movimentos devem somar zero.");
      return;
    }
    if (second) return problem("Só a transferência tem mais de um movimento.");
    if (entry.kind === "income" && first!.amount < 0) problem("A entrada deve ser positiva.");
    if (entry.kind === "expense" && first!.amount > 0) problem("O gasto deve ser negativo.");
  });

export type EntryKind = z.infer<typeof entryKindSchema>;
export type Movement = z.infer<typeof movementSchema>;
export type Entry = z.infer<typeof entrySchema>;
