"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./entries.module.css";

/**
 * Janela de um lançamento (#340 e #353): abre por cima da lista com o foco no título. Ao fechar, o foco
 * volta para a linha que abriu; se ela saiu da lista, vai para o título da página, a não ser que outra
 * coisa já tenha pedido o foco (o "Desfazer").
 */
export function EntryDialog({
  title,
  returnTo,
  onClose,
  children,
}: {
  title: string;
  /** O id do elemento que recebe o foco ao fechar. */
  returnTo: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    heading.current!.focus();
    return () => {
      element.close();
      // Depois de a lista se redesenhar: o item salvo pode ter ido para outro mês.
      requestAnimationFrame(() => {
        const row = document.getElementById(returnTo);
        if (row) return row.focus();
        const title = document.querySelector("h1");
        if (!title || document.activeElement !== document.body) return;
        title.tabIndex = -1;
        title.focus();
      });
    };
  }, [returnTo]);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}
