import type { AccountOption, CategoryOption } from "../entries/client";
import { centsToInput } from "../entries/money";
import type { TemplateChanges } from "./client";
import { recurrencesCopy as text } from "./copy";

// Os campos que se repetem em cada lançamento: valor, conta, categoria e nome. Servem para cadastrar e
// para editar.

export interface Template {
  amount: number;
  accountId: string;
  categoryId: string | null;
  description: string | null;
}

/** O que mudou em relação ao que está salvo, no formato dos PATCH. */
export function changesFrom(saved: Template, input: Template): TemplateChanges {
  return {
    ...(input.amount === saved.amount ? {} : { amount: input.amount }),
    ...(input.accountId === saved.accountId ? {} : { accountId: input.accountId }),
    ...(input.categoryId === saved.categoryId ? {} : { categoryId: input.categoryId }),
    ...(input.description === saved.description ? {} : { description: input.description }),
  };
}

export function TemplateFields({
  kind,
  accounts,
  categories,
  saved,
  amountHintId,
}: {
  kind: "expense" | "income";
  accounts: AccountOption[];
  categories: CategoryOption[];
  saved?: Template;
  amountHintId?: string;
}) {
  const categoryId = saved?.categoryId ?? "";
  const visible = categories.filter(
    (c) =>
      c.kind === kind &&
      (!c.hidden || c.id === categoryId || c.children.some((child) => child.id === categoryId)),
  );
  // Conta arquivada não vem na lista: sem esta opção, o campo mudaria de conta sem a pessoa pedir.
  const missingAccount = saved && !accounts.some((a) => a.id === saved.accountId);
  return (
    <>
      <label>
        {text.amount}
        <input
          name="amount"
          required
          inputMode="decimal"
          autoComplete="off"
          autoFocus={saved !== undefined}
          placeholder={text.amountPlaceholder}
          aria-describedby={amountHintId}
          defaultValue={saved ? centsToInput(saved.amount) : ""}
        />
      </label>
      {amountHintId && <small id={amountHintId}>{text.amountHint}</small>}
      <label>
        {text.account}
        <select name="accountId" required defaultValue={saved?.accountId ?? accounts[0]?.id}>
          {missingAccount && <option value={saved.accountId}>{text.currentAccount}</option>}
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.category}
        <select key={kind} name="categoryId" defaultValue={categoryId}>
          <option value="">{text.noCategory}</option>
          {visible.map((category) => (
            <optgroup key={category.id} label={category.name}>
              <option value={category.id}>{category.name}</option>
              {category.children
                .filter((child) => !child.hidden || child.id === categoryId)
                .map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        {text.description}
        <input
          name="description"
          maxLength={140}
          autoComplete="off"
          placeholder={text.descriptionPlaceholder}
          defaultValue={saved?.description ?? ""}
        />
      </label>
    </>
  );
}
