"use client";

import { useState } from "react";

export type Theme = "system" | "light" | "dark";

export function ThemePicker({ initialTheme }: { initialTheme: Theme }) {
  const [theme, setTheme] = useState(initialTheme);

  return (
    <label className="theme-picker">
      Tema
      <select
        value={theme}
        onChange={(event) => {
          const next = event.target.value as Theme;
          setTheme(next);
          document.documentElement.dataset.theme = next;
          const secure = location.protocol === "https:" ? "; Secure" : "";
          document.cookie = `rumo_theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
        }}
      >
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Escuro</option>
      </select>
    </label>
  );
}
