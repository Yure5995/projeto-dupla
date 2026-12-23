"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Card } from "../components";
import type { EntryProposal } from "../entry-proposals/client";
import { entryProposalCopy } from "../entry-proposals/copy";
import { EntryProposalCard } from "../entry-proposals/entry-proposal-card";
import styles from "./assistant.module.css";
import {
  assistantClient,
  PROPOSE_ENTRY,
  UNAVAILABLE,
  type ChatMessage,
  type Conversation,
  type ConversationSummary,
} from "./client";
import { assistantCopy as text } from "./copy";

// Tela do assistente (M5-06, RF-IA-01, 03 e 04, RNF-SEG-27). A conversa nasce na primeira mensagem, para
// não guardar conversa vazia. O aviso de que é uma IA fica sempre visível.

/** Tamanho máximo de uma mensagem, o mesmo da API. */
const maxLength = 2_000;
/** A partir de quantas mensagens restantes no dia a tela avisa. */
const warnAt = 5;

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

type Busy = "" | "sending" | "opening" | "removing";

export function Assistant() {
  const [saved, setSaved] = useState<ConversationSummary[] | null>(null);
  const [mock, setMock] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Gastos para confirmar, pela mensagem que os propôs. Some ao trocar de conversa: um cartão refeito
  // teria outra chave e poderia gravar de novo um gasto já confirmado.
  const [proposals, setProposals] = useState<Record<string, EntryProposal[]>>({});
  // Muda quando outra conversa abre: a lista nasce de novo e o leitor de tela não lê tudo como novidade.
  const [opened, setOpened] = useState(0);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState("");
  const [down, setDown] = useState("");
  const [status, setStatus] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const client = assistantClient();
    void (async () => {
      const list = await client.list();
      const latest = list.ok ? list.value.find((item) => item.messageCount > 0) : undefined;
      const conversation = latest ? await client.get(latest.id) : null;
      if (!active) return;
      setMock(client.mock);
      if (!list.ok) return setLoadError(list.message);
      if (conversation && !conversation.ok) return setLoadError(conversation.message);
      if (conversation) show(conversation.value);
      setSaved(list.value);
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  // A mensagem mais nova fica à vista, sem mexer na rolagem da página.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, busy, opened]);

  function show(conversation: Conversation | null) {
    setCurrentId(conversation?.id ?? null);
    setMessages(conversation?.messages ?? []);
    setProposals({});
    setOpened((value) => value + 1);
    setConfirming(false);
    setError("");
    setDown("");
    setStatus("");
  }

  async function open(id: string) {
    setBusy("opening");
    const result = await assistantClient().get(id);
    setBusy("");
    if (result.ok) show(result.value);
    else setError(result.message);
  }

  async function send() {
    const message = draft.trim();
    if (busy) return;
    if (!message) return setError(text.emptyMessage);
    setBusy("sending");
    setError("");
    setDown("");
    setStatus("");
    setConfirming(false);
    const client = assistantClient();
    // Uma conversa que ficou vazia (a IA não respondeu antes) serve para esta mensagem.
    let id = currentId ?? saved?.find((item) => item.messageCount === 0)?.id;
    if (!id) {
      const created = await client.create();
      if (!created.ok) {
        setBusy("");
        return setError(created.message);
      }
      id = created.value.id;
      setSaved((items) => [created.value, ...(items ?? [])]);
    }
    const result = await client.send(id, message);
    setBusy("");
    if (!result.ok) {
      if (result.code === UNAVAILABLE) setDown(result.message);
      else setError(result.message);
      return;
    }
    const { userMessage, assistantMessage, messagesLeftToday } = result.value;
    setCurrentId(id);
    setMessages((items) => [...items, userMessage, assistantMessage]);
    if (result.value.proposals.length > 0)
      setProposals((items) => ({ ...items, [assistantMessage.id]: result.value.proposals }));
    setLeft(messagesLeftToday);
    setDraft("");
    setSaved((items) => {
      const conversation = items?.find((item) => item.id === id);
      if (!items || !conversation) return items;
      const updated = {
        ...conversation,
        messageCount: conversation.messageCount + 2,
        updatedAt: assistantMessage.createdAt,
      };
      return [updated, ...items.filter((item) => item.id !== id)];
    });
  }

  async function remove() {
    if (!currentId || busy) return;
    setBusy("removing");
    const result = await assistantClient().remove(currentId);
    setBusy("");
    if (!result.ok) return setError(result.message);
    setSaved((items) => items?.filter((item) => item.id !== currentId) ?? null);
    show(null);
    setStatus(text.removed);
    field.current?.focus();
  }

  function startNew() {
    show(null);
    field.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  const stored = saved?.filter((item) => item.messageCount > 0) ?? [];

  return (
    <>
      <div className={styles.notice} role="note">
        <strong>{text.aiNotice}</strong>
        <p>{text.aiLimits}</p>
      </div>
      <Card title={text.conversation}>
        {mock && <p className="muted">{text.mockNotice}</p>}
        {loadError ? (
          <>
            <p role="alert" className={styles.error}>
              {loadError}
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  setAttempt((value) => value + 1);
                }}
              >
                {text.retry}
              </button>
            </div>
          </>
        ) : saved === null ? (
          <p role="status">{text.loading}</p>
        ) : (
          <>
            {messages.length === 0 && busy !== "sending" && (
              <>
                <p>{text.empty}</p>
                <div className={styles.actions} role="group" aria-label={text.examplesLabel}>
                  {text.examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setDraft(example);
                        setError("");
                        field.current?.focus();
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div
              key={opened}
              ref={log}
              className={styles.log}
              role="log"
              aria-label={text.conversation}
              tabIndex={messages.length > 0 ? 0 : undefined}
            >
              <ol className={styles.messages}>
                {messages.map((message) => (
                  <Message
                    key={message.id}
                    message={message}
                    openProposal={message.id in proposals}
                  />
                ))}
                {busy === "sending" && (
                  <>
                    <li className={styles.mine}>
                      <strong>{text.you}</strong>
                      <p className={styles.text}>{draft.trim()}</p>
                    </li>
                    <li>
                      <p>{text.waiting}</p>
                    </li>
                  </>
                )}
              </ol>
            </div>
            {/* Fora da conversa, que tem rolagem própria: o botão de confirmar fica sempre à vista. */}
            {Object.entries(proposals).flatMap(([id, items]) =>
              items.map((proposal, index) => (
                <EntryProposalCard key={`${id}-${index}`} proposal={proposal} />
              )),
            )}
            {down && (
              <div className={styles.down} role="alert">
                <strong>{text.downTitle}</strong>
                <p>{down}</p>
                <p>{text.downText}</p>
              </div>
            )}
            <form className={styles.form} onSubmit={submit}>
              <label htmlFor="assistant-message">{text.message}</label>
              <textarea
                id="assistant-message"
                ref={field}
                className={styles.field}
                value={busy === "sending" ? "" : draft}
                maxLength={maxLength}
                // Não desabilita enquanto espera: o foco do teclado sairia do campo.
                readOnly={busy !== ""}
                aria-describedby={error ? "assistant-hint assistant-error" : "assistant-hint"}
                aria-invalid={error ? true : undefined}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError("");
                }}
                onKeyDown={onKeyDown}
              />
              <small id="assistant-hint">{text.messageHint}</small>
              {error && (
                <p id="assistant-error" className={styles.error} role="alert">
                  {error}
                </p>
              )}
              <p className={styles.status} role="status">
                {status || (left !== null && left <= warnAt ? text.messagesLeft(left) : "")}
              </p>
              <div className={styles.actions}>
                <button type="submit" disabled={busy !== ""}>
                  {busy === "sending" ? text.sending : down ? text.retry : text.send}
                </button>
                {messages.length > 0 && !confirming && (
                  <>
                    <button type="button" disabled={busy !== ""} onClick={startNew}>
                      {text.newConversation}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== ""}
                      onClick={() => setConfirming(true)}
                    >
                      {text.remove}
                    </button>
                  </>
                )}
              </div>
            </form>
            {confirming && (
              <div role="group" aria-labelledby="assistant-remove">
                <p id="assistant-remove">{text.removeQuestion}</p>
                <div className={styles.actions}>
                  <button
                    type="button"
                    autoFocus
                    disabled={busy !== ""}
                    onClick={() => setConfirming(false)}
                  >
                    {text.cancel}
                  </button>
                  <button type="button" disabled={busy !== ""} onClick={() => void remove()}>
                    {busy === "removing" ? text.removing : text.removeConfirm}
                  </button>
                </div>
              </div>
            )}
            {stored.length > 0 && (
              <details className={styles.saved}>
                <summary>{text.saved(stored.length)}</summary>
                <ul>
                  {stored.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={item.id === currentId ? "true" : undefined}
                        disabled={busy !== ""}
                        onClick={() => void open(item.id)}
                      >
                        {text.savedItem(
                          dateTime.format(new Date(item.updatedAt)),
                          item.messageCount,
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </Card>
    </>
  );
}

function Message({ message, openProposal }: { message: ChatMessage; openProposal: boolean }) {
  const mine = message.role === "user";
  const sources = message.sources.flatMap((name) => text.sources[name] ?? []);
  return (
    <li className={mine ? styles.mine : undefined}>
      <strong>{mine ? text.you : text.assistant}</strong>
      <p className={styles.text}>{message.text}</p>
      {!mine && sources.length > 0 && (
        <p className={styles.sources}>
          {text.sourcesLabel}{" "}
          {sources.map(({ label, href }) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </p>
      )}
      {/* Número sem fonte (RF-IA-03): a pessoa sabe que ele não saiu dos dados dela. */}
      {!mine && message.sources.length === 0 && /\d/.test(message.text) && (
        <p className={styles.sources}>{text.noSources}</p>
      )}
      {message.sources.includes(PROPOSE_ENTRY) && !openProposal && (
        <p className={styles.sources}>{entryProposalCopy.closed}</p>
      )}
    </li>
  );
}
