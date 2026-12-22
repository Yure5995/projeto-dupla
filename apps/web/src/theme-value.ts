export type Theme = "system" | "light" | "dark";

export const themeCookie = "rumo_theme";

/** O tema guardado no cookie; sem cookie, ou com valor estranho, segue o do sistema. */
export function themeFrom(value: string | undefined): Theme {
  return value === "light" || value === "dark" ? value : "system";
}
