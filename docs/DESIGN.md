# Guia visual do Rumo

Tirado do protótipo `Rumo — Protótipo do App - Rumo Kids.html` (8 telas). O Rumo Adulto usa **a mesma linguagem visual**.
Os valores abaixo viram os tokens da web (cartão M0-05) e depois do app React Native. Mudar um token é decisão dos dois
(linha no `docs/DECISOES.md`).

**Regra:** nada de cor, tamanho ou raio "solto" no código das telas. Tudo sai destes tokens.

## Cores

| Token | Valor | Onde usa |
|---|---|---|
| `fundo` | `#EEF5FF` | Fundo da tela |
| `superficie` | `#FFFFFF` | Cartões, barra de abas, botões secundários |
| `superficie-suave` | `#F4F7FC` | Áreas internas de cartão |
| `borda` | `#D6E3F5` | Borda de cartões, campos e barra de abas |
| `texto` | `#14213D` | Texto principal e títulos |
| `texto-suave` | `#4A5672` | Texto de apoio, abas não selecionadas |
| `texto-apagado` | `#9AABC7` | Só decoração e itens desabilitados (contraste 2,3: **não** usar em texto que precisa ser lido, nem em placeholder) |
| `primaria` | `#1F5BD8` | Cartão de destaque (saldo), botão principal, aba ativa, links |
| `primaria-escura` | `#1747AB` | Hover e pressionado da primária |
| `primaria-clara` | `#DCE8FF` | Fundo da aba ativa, texto sobre a primária |
| `primaria-fundo` | `#E3ECF8` | Chips e etiquetas azuis |
| `positivo` | `#0E7A4E` | Entradas, "rendeu", sucesso |
| `positivo-escuro` | `#0B5F3C` | Texto positivo sobre fundo claro |
| `positivo-fundo` | `#E6F6EE` | Fundo de aviso positivo (alternativa: `#D3F2E2`) |
| `negativo` | `#B3361F` | Gastos acima do limite, erros, saldo negativo |
| `negativo-fundo` | `#FFE4DC` | Fundo de alerta |
| `atencao-fundo` | `#FFF1C7` | Fundo de aviso (ex.: orçamento em 80%) |
| `atencao-texto` | `#6B4600` | Texto sobre o fundo de aviso (alternativa: `#8A5A00`) |
| `roxo` | `#5B3FC4` | Ícones de categoria e destaques secundários (variante `#6B4BD8`) |
| `roxo-fundo` | `#E9E3FF` | Fundo do ícone roxo (alternativa: `#E7E0FF`) |
| `verde-marca` | `#C9EF5A`, `#8BD15E`, `#5FB548`, `#2F7D32` | Cores do broto/mascote e ilustrações |

**Dinheiro:** entrada em `positivo`, gasto em `texto` (não em vermelho; vermelho só quando passa do limite ou o saldo fica negativo).

## Tipografia
- Fonte **Nunito** (Google Fonts, licença OFL), com `system-ui, sans-serif` de reserva.
- Texto base **17 px**, altura de linha **1.45**.
- Números de dinheiro sempre com `font-variant-numeric: tabular-nums`.

| Uso | Tamanho | Peso |
|---|---|---|
| Valor de destaque (saldo) | 42 px | 900 |
| Título da tela | 26–28 px | 900 |
| Título de seção/cartão | 16–20 px | 800 |
| Texto | 15–17 px | 400–700 |
| Legenda, abas | 12–14 px | 800 |

Os pesos são fortes (700, 800 e 900): é parte da identidade.

## Forma e espaço
- **Raios:** 8, 12, 16, 24 e 28 px. Cartão comum 24 px; cartão de destaque 28 px; botão e item de lista 16 px; ícone 14 px; pílula 999 px.
- **Bordas:** 2 px sólidas na cor `borda`. Cartão selecionado ou ativo: 2 px na cor do estado (`primaria`, `positivo`, `negativo`).
- **Sombras:** não usa. A separação é feita com borda e cor de fundo.
- **Espaço:** a tela tem margem lateral de 20 px; distância entre blocos 18 px; dentro do cartão 16–20 px; itens 12–14 px.
- **Alvo de toque:** no mínimo 44 px de altura (botões principais 48 px; itens de lista 64 px).

## Padrões de componente
- **Cartão de destaque** (o saldo no Início): fundo `primaria`, texto branco, valor em 42 px/900, legenda em `primaria-clara`, raio 28 px, e um botão branco dentro.
- **Item de lista** (lançamento, conta, atalho): fundo branco, borda 2 px, raio 24 px, ícone num quadrado de 44 px com raio 14 px e fundo claro da cor da categoria, texto à direita.
- **Barra de abas** de baixo: 5 colunas iguais, fundo branco, borda em cima, ícone + rótulo de 12 px. A aba ativa fica em `primaria`, peso 900, com uma pílula `primaria-clara` atrás do ícone. As outras ficam em `texto-suave`, peso 800.
- **Botão secundário/pílula:** branco, borda 2 px, raio 999 px, 44 px de altura, texto 14 px/800.
- **Ícones:** traço (stroke) de 2.2 px, cantos arredondados, `currentColor`.
- **Layout:** pensado primeiro para celular (390 px de largura). No computador, a coluna fica centralizada com largura máxima.

## O que muda no Rumo Adulto
- As abas são as do REQUISITOS (Início · Controle · Planejar · Assistente · Mais), no mesmo estilo de barra.
- 🟡 O mascote **Broto** é do Kids. Proposta: no Adulto, sem mascote nas telas de dinheiro; o broto só aparece como logo e em telas vazias ou de conquista. Confirmar com os dois.
- Os textos são de adulto (sem "Oi, Theo!"), mas no mesmo tom próximo e simples.
- Acessibilidade: conferi o contraste das combinações principais (texto, primária, positivo, negativo, atenção, roxo): todas passam de 4,5:1 (WCAG AA). A única que falha é `texto-apagado` sobre branco (2,3:1). O teste automático (RNF-QUA-08) confere de novo nas telas.
