"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { AccountForm } from "./account-form";
import { AdjustForm } from "./adjust-form";
import { accountsClient, type AccountList, type AccountView } from "./client";
import { accountsCopy as text } from "./copy";
import { RenameForm } from "./rename-form";
import styles from "./accounts.module.css";

// Tela de contas (M2-17, RF-CTA-01, 02, 04, 05): saldo total e de cada conta, cadastrar com saldo inicial,
// ajustar o saldo, renomear (M2-23) e arquivar. Usa as rotas do M2-03 e do M2-06.

export function Accounts() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => accountsClient(), []);
  const [data, setData] = useState<AccountList | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.list(true);
    if (result.ok) setData(result.value);
    else setError(result.message);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retry() {
    setError("");
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function changed(message: string) {
    setAdjustingId(null);
    setRenamingId(null);
    setError("");
    setStatus(message);
    await load();
  }

  async function setArchived(account: AccountView, archived: boolean) {
    setStatus("");
    setBusy(true);
    const result = await client.setArchived(account, archived);
    setBusy(false);
    if (result.ok)
      return changed(archived ? text.archived(account.name) : text.unarchived(account.name));
    setError(result.message);
    // Mudou em outro aparelho: traz a versão nova para a pessoa tentar de novo.
    await load();
  }

  const archivedCount = data?.items.filter((a) => a.archived).length ?? 0;
  const visible = data?.items.filter((a) => showArchived || !a.archived) ?? [];

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      {data === null && error ? (
        <button
          type="button"
          className={styles.button}
          disabled={busy}
          onClick={() => void retry()}
        >
          {text.retry}
        </button>
      ) : data === null ? (
        <p className="muted">{text.loading}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Card title={text.total} variant="hero">
            <Money cents={data.total} className="total" />
            <small>{text.totalHint}</small>
          </Card>
          <Card title={text.list} variant="full">
            {archivedCount > 0 && (
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(event) => setShowArchived(event.target.checked)}
                />
                {text.showArchived(archivedCount)}
              </label>
            )}
            {visible.length === 0 ? (
              <p>{archivedCount > 0 ? text.onlyArchived : text.empty}</p>
            ) : (
              <ul className="rows">
                {visible.map((account) => (
                  <li key={account.id}>
                    <div className={styles.info}>
                      <strong>{account.name}</strong>
                      <small>
                        {text.kinds[account.kind]}
                        {account.archived && ` · ${text.archivedTag}`}
                      </small>
                    </div>
                    <div className={styles.side}>
                      <Money cents={account.balance} />
                      <div className={styles.actions}>
                        {!account.archived && (
                          <button
                            type="button"
                            className={styles.button}
                            disabled={busy}
                            aria-label={text.renameLabel(account.name)}
                            aria-expanded={renamingId === account.id}
                            onClick={() => {
                              setStatus("");
                              setError("");
                              setRenamingId(renamingId === account.id ? null : account.id);
                            }}
                          >
                            {text.rename}
                          </button>
                        )}
                        {!account.archived && (
                          <button
                            type="button"
                            className={styles.button}
                            disabled={busy}
                            aria-label={text.adjustLabel(account.name)}
                            aria-expanded={adjustingId === account.id}
                            onClick={() => {
                              setStatus("");
                              setError("");
                              setAdjustingId(adjustingId === account.id ? null : account.id);
                            }}
                          >
                            {text.adjust}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.button}
                          disabled={busy}
                          aria-label={
                            account.archived
                              ? text.unarchiveLabel(account.name)
                              : text.archiveLabel(account.name)
                          }
                          onClick={() => void setArchived(account, !account.archived)}
                        >
                          {account.archived ? text.unarchive : text.archive}
                        </button>
                      </div>
                    </div>
                    {renamingId === account.id && !account.archived && (
                      <RenameForm
                        client={client}
                        account={account}
                        onSaved={(name) => void changed(text.renamed(name))}
                        onCancel={() => setRenamingId(null)}
                      />
                    )}
                    {adjustingId === account.id && !account.archived && (
                      <AdjustForm
                        client={client}
                        account={account}
                        onSaved={() => void changed(text.adjusted(account.name))}
                        onCancel={() => setAdjustingId(null)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={text.add} variant="full">
            <AccountForm
              client={client}
              today={today}
              onCreated={(name) => void changed(text.created(name))}
            />
          </Card>
        </div>
      )}
    </>
  );
}
