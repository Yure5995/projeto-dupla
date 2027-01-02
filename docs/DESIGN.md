# Guia visual do Rumo

Tirado do protótipo navegável verde, escolhido por Yure em 02/01/2027:
https://claude.ai/artifact/8Myco29cCBCsGHq7Zu4zba. Ele vale no lugar do protótipo azul e do Figma.
Os valores abaixo são os tokens da web, em `apps/web/app/theme.css`. Mudar um token pede uma linha no `docs/DECISOES.md`.

**Regra:** nada de cor "solta" no código das telas. Toda cor sai destes tokens.

**Onde estamos:** as cores já valem no app inteiro. As medidas e os componentes abaixo são o alvo do redesenho (#354) e
entram tela por tela. Tela ainda não redesenhada continua com a forma antiga.

## Cores

| Token | Na web | Claro | Escuro | Onde usa |
|---|---|---|---|---|
| `fundo` | `--bg` | `#F3F5F1` | `#000000` | Fundo da tela |
| `superficie` | `--paper` | `#FFFFFF` | `#121413` | Cartões, barra de abas, botões secundários |
| `borda` | `--line` | `#E1E6E0` | `#2D322F` | Borda de cartão e linhas entre itens (só separa: não chega a 3:1) |
| `texto` | `--ink` | `#10231B` | `#F3F6F4` | Texto principal e títulos |
| `texto-suave` | `--muted` | `#52615A` | `#A9B2AD` | Texto de apoio, texto de exemplo nos campos, abas não selecionadas |
| `primaria` | `--blue` | `#0E5A3C` | `#3FD98B` | Botão principal, aba ativa, links, progresso, foco |
| `sobre-primaria` | `--on-primary` | `#FFFFFF` | `#00210F` | Texto e ícone em cima da primária |
| `primaria-clara` | `--pale` | `#E3F1E8` | `#0E2C1D` | Fundo da aba ativa, etiquetas, trilho das barras |
| `destaque` | `--hero` | `#0E5A3C` | `#0B100D` | Fundo do cartão de destaque |
| `destaque-fio` | `--hero-line` | `#0E5A3C` | `#3FD98B` a 34% | Borda do cartão de destaque |
| `destaque-texto` | `--hero-text` | `#FFFFFF` | `#F3F6F4` | Texto do cartão de destaque |
| `destaque-valor` | `--hero-value` | `#FFFFFF` | `#3FD98B` | Número principal do cartão de destaque |
| `positivo` | `--green` | `#0E5A3C` | `#3FD98B` | Entradas, "rendeu", sucesso |
| `positivo-fundo` | `--success-bg` | `#E3F1E8` | `#0E2C1D` | Fundo de aviso positivo |
| `negativo` | `--danger` | `#B4441A` | `#FF9C88` | Gasto acima do limite, erro, saldo negativo |
| `negativo-fundo` | `--danger-bg` | `#FBEDE7` | `#34170F` | Fundo de alerta |
| `atencao` | `--warning` | `#7A5200` | `#F2CE68` | Texto, ícone e barra de aviso (ex.: orçamento em 80%) |
| `atencao-fundo` | `--warning-bg` | `#F2F7DC` | `#282108` | Fundo de aviso |

`--blue` é um nome do tema antigo: hoje a cor é verde. Trocar o nome mexe em quase todas as telas, então fica para um PR só disso.

O protótipo tem mais três cores, que entram na web quando a primeira tela redesenhada precisar delas:

| Token | Claro | Escuro | Onde usa |
|---|---|---|---|
| `superficie-suave` | `#EEF1ED` | `#1B1E1C` | Áreas dentro do cartão |
| `lima` | `#C9EF5A` | `#262E0E` | Fundo de um destaque pequeno |
| `sobre-lima` | `#10231B` | `#C9EF5A` | Texto em cima do `lima` |

**No escuro:** o fundo é preto de verdade e os cartões são cinza quase preto. O verde aparece só no que importa: número
principal, botão, aba ativa e progresso. Nada de fundo verde-escuro na tela nem de cartão inteiro verde.

**Dinheiro:** entrada em `positivo`, gasto em `texto` (não em vermelho; `negativo` só quando passa do limite ou o saldo fica
abaixo de zero).

**Primária e positivo são o mesmo verde.** Num gráfico, não use as duas para separar duas coisas. Para "abaixo da meta",
use `atencao`. Cor nunca é o único sinal: junte texto, ícone ou listra.

**Cores de categoria** são escolha da pessoa (lista em `apps/web/src/categories/look.ts`) e não seguem a marca. O azul continua lá.

## Tipografia
- Fonte **Nunito** (Google Fonts, licença OFL), com `system-ui, sans-serif` de reserva.
- Números de dinheiro sempre com `font-variant-numeric: tabular-nums`.

| Uso | Tamanho | Peso |
|---|---|---|
| Valor de destaque (saldo) | 42 px (36 px em cartão menor) | 900 |
| Título da tela | 24–26 px | 900 |
| Título de seção ou cartão | 17–20 px | 800–900 |
| Texto | 15–16 px, altura de linha 1,35 | 700–800 |
| Apoio, legenda, abas | 14 px | 700–800 |

Os pesos são fortes (700, 800 e 900): é parte da identidade.

## Forma e espaço
- **Raio de botão e campo de uma linha:** metade da altura (44 px de altura, raio 22; 48, raio 24; 52, raio 26).
- **Raio de cartão com várias linhas:** 28 px. **Quadrado do ícone:** 12 px. **Etiqueta:** 999 px.
- **Bordas:** 2 px sólidas na cor `borda`. Selecionado ou ativo: 2 px em `primaria`.
- **Borda de campo:** use `texto-suave`, que passa de 3:1. A `borda` sozinha é clara demais para mostrar onde tocar.
- **Sombras:** cartão não tem. Só o que flutua por cima da tela (barra de abas, botão "+") pode ter.
- **Espaço:** margem lateral da tela 20 px; entre blocos 12 px; dentro do cartão 14–20 px; entre itens 8–10 px.
- **Alvo de toque:** no mínimo 44 px de altura; botão principal 52 px.

## Padrões de componente
- **Cartão de destaque** (o saldo no Início): fundo `destaque`, borda `destaque-fio`, texto `destaque-texto`, valor em
  `destaque-valor`, 42 px/900, raio 28 px.
- **Botão "+"** (lançar): redondo, fundo `primaria`, ícone em `sobre-primaria`.
- **Barra de abas** de baixo: 5 colunas iguais, ícone e rótulo. A aba ativa fica em `primaria`, com uma pílula atrás do
  ícone. As outras ficam em `texto-suave`.
- **Botão secundário:** fundo `superficie`, borda de 2 px, mesma altura e raio do botão principal.
- **Ícones:** traço (stroke) de 2,2 px, pontas e cantos arredondados, `currentColor`.
- **Logo:** letra "R" em `sobre-primaria` num quadrado `primaria`. O ícone do app instalado usa as cores do tema claro.
- **Foco do teclado:** contorno de 3 px em `primaria`, afastado do elemento.
- **Movimento:** curto, e desligado para quem pede menos movimento no aparelho (`prefers-reduced-motion`).
- **Layout:** pensado primeiro para celular (390 px de largura). O protótipo só tem o celular: no computador, a coluna fica
  centralizada com largura máxima, até a versão do computador ser desenhada no #354.

## Regras do Rumo Adulto
- As abas são as do REQUISITOS: Início · Controle · Planejar · Assistente · Mais.
- **Sem mascote** e sem personagem em nenhuma tela.
- Textos de adulto, em tom próximo e simples.
- **Contraste:** todos os pares de texto dos tokens acima passam de 4,5:1 (WCAG AA) nos dois temas. O menor é `negativo`
  sobre `primaria-clara`, no claro: 4,7:1. O botão principal tem 8,2:1 no claro e 9,4:1 no escuro; o foco passa de 7:1
  sobre o fundo. O teste automático (RNF-QUA-08) confere de novo nas telas.
