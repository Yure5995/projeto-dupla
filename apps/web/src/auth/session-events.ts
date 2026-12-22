// Avisos sobre a sessão, para uma tela só mostrar "Entre na sua conta" no lugar de vários erros (#348).
// Quem chama a API avisa que não há sessão; o login avisa que a pessoa entrou.

type Listener = () => void;

let signedOutPath: string | null = null;
const signedOutListeners = new Set<Listener>();
const signedInListeners = new Set<Listener>();

/** Uma leitura voltou 401: não há sessão. `path` é a tela que fez a leitura, e só ela mostra o aviso. */
export function reportSignedOut(path: string): void {
  signedOutPath = path;
  signedOutListeners.forEach((listener) => listener());
}

/** A pessoa entrou: o aviso some e quem esperava o login segue. */
export function reportSignedIn(): void {
  clearSignedOut();
  signedInListeners.forEach((listener) => listener());
}

/** A pessoa saiu da tela do aviso: ao voltar, a tela tenta ler de novo. */
export function clearSignedOut(): void {
  signedOutPath = null;
  signedOutListeners.forEach((listener) => listener());
}

export const signedOutAt = () => signedOutPath;

export function onSignedOutChange(listener: Listener): () => void {
  signedOutListeners.add(listener);
  return () => void signedOutListeners.delete(listener);
}

export function onSignedIn(listener: Listener): () => void {
  signedInListeners.add(listener);
  return () => void signedInListeners.delete(listener);
}
