"use client";

import { useSyncExternalStore } from "react";
import { themeCookie, themeFrom, type Theme } from "./theme-value";

// O tema em uso fica no `data-theme` do <html>. O seletor lê dali, e não de um estado próprio, para não
// mostrar o tema antigo quando a pessoa volta para esta tela pelo histórico.
function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function ThemePicker({ initialTheme }: { initialTheme: Theme }) {
  const theme = useSyncExternalStore(
    watchTheme,
    () => themeFrom(document.documentElement.dataset.theme),
    () => initialTheme,
  );

  return (
    <label className="theme-picker">
      Tema
      <select
        value={theme}
        onChange={(event) => {
          const next = event.target.value as Theme;
          document.documentElement.dataset.theme = next;
          const secure = location.protocol === "https:" ? "; Secure" : "";
          document.cookie = `${themeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
        }}
      >
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Escuro</option>
      </select>
    </label>
  );
}
