import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * `false` no HTML que vem do servidor e `true` quando o JavaScript assume a tela. Botão de envio que já
 * aparece nesse HTML fica desativado até lá: antes disso o navegador mandaria o formulário por conta
 * própria, recarregaria a página e apagaria o que a pessoa digitou (#343).
 */
export const useReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
