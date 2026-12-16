// Ícones e cores que a pessoa pode escolher para uma categoria (RF-CAT-02, ⏬ ícone e cor).
// A API guarda o nome do ícone (os mesmos das categorias padrão do M2-02) e a cor em #RRGGBB.
// A web ainda não tem biblioteca de ícones: cada nome vira um emoji, só para enfeitar.

export interface IconChoice {
  key: string;
  label: string;
  glyph: string;
}

export const ICONS: readonly IconChoice[] = [
  { key: "home", label: "Casa", glyph: "🏠" },
  { key: "utensils", label: "Comida", glyph: "🍽️" },
  { key: "shopping-cart", label: "Mercado", glyph: "🛒" },
  { key: "car", label: "Carro", glyph: "🚗" },
  { key: "bus", label: "Ônibus", glyph: "🚌" },
  { key: "fuel", label: "Combustível", glyph: "⛽" },
  { key: "heart-pulse", label: "Saúde", glyph: "🩺" },
  { key: "pill", label: "Remédio", glyph: "💊" },
  { key: "graduation-cap", label: "Estudo", glyph: "🎓" },
  { key: "book", label: "Livro", glyph: "📚" },
  { key: "party-popper", label: "Festa", glyph: "🎉" },
  { key: "plane", label: "Viagem", glyph: "✈️" },
  { key: "tv", label: "TV e streaming", glyph: "📺" },
  { key: "shopping-bag", label: "Compras", glyph: "🛍️" },
  { key: "shirt", label: "Roupa", glyph: "👕" },
  { key: "receipt", label: "Contas", glyph: "🧾" },
  { key: "zap", label: "Luz", glyph: "💡" },
  { key: "smartphone", label: "Celular", glyph: "📱" },
  { key: "paw-print", label: "Pet", glyph: "🐾" },
  { key: "baby", label: "Criança", glyph: "🧸" },
  { key: "gift", label: "Presente", glyph: "🎁" },
  { key: "briefcase", label: "Trabalho", glyph: "💼" },
  { key: "sparkles", label: "Extra", glyph: "✨" },
  { key: "rotate-ccw", label: "Reembolso", glyph: "↩️" },
  { key: "trending-up", label: "Rendimento", glyph: "📈" },
  { key: "piggy-bank", label: "Poupança", glyph: "🐷" },
  { key: "ellipsis", label: "Outros", glyph: "•••" },
];

const byKey = new Map(ICONS.map((icon) => [icon.key, icon]));

/** Emoji do ícone. Nome que a web não conhece vira um ponto, para não quebrar a lista. */
export function glyphOf(icon: string | null): string | null {
  if (icon === null) return null;
  return byKey.get(icon)?.glyph ?? "•";
}

export interface ColorChoice {
  value: string;
  label: string;
}

/** Cores escuras o bastante para aparecer no fundo branco (só enfeitam: o nome vem sempre escrito). */
export const COLORS: readonly ColorChoice[] = [
  { value: "#1F5BD8", label: "Azul" },
  { value: "#0E7A4E", label: "Verde" },
  { value: "#B3361F", label: "Vermelho" },
  { value: "#B26A00", label: "Laranja" },
  { value: "#7A3DB8", label: "Roxo" },
  { value: "#C2306E", label: "Rosa" },
  { value: "#0F7C8C", label: "Turquesa" },
  { value: "#4A5672", label: "Cinza" },
];

export function colorLabel(value: string | null): string | null {
  if (value === null) return null;
  return COLORS.find((c) => c.value.toLowerCase() === value.toLowerCase())?.label ?? value;
}
