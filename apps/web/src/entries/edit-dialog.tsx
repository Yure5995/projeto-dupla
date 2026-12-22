"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./entries.module.css";

/**
 * Janela de edição (#340): abre por cima da lista com o foco no título. Ao fechar (salvar, cancelar ou
 * Esc), o foco volta para o botão que abriu; se o item saiu da lista, vai para o título da página.
 */
export function EditDialog({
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
        const target = document.getElementById(returnTo) ?? document.querySelector("h1");
        if (!target) return;
        if (target.tagName === "H1") target.tabIndex = -1;
        target.focus();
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
