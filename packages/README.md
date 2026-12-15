# Pacotes compartilhados

- `tipos/` → contratos e schemas Zod (cartão M0-03, B)
- `motor/` → contas do dinheiro, TypeScript puro (cartão M0-03, B)

## Contratos da fundação

- `@rumo/tipos` valida centavos e pontos-base como inteiros seguros para JSON e datas civis como `AAAA-MM-DD`. No banco, use `bigint` para centavos.
- `@rumo/motor` recebe o instante explicitamente para obter a data civil em São Paulo. O arredondamento vai para o inteiro mais próximo, com empates afastados de zero. As operações usam `bigint` durante o cálculo e validam o resultado antes de devolvê-lo em centavos.
- A web usa os mesmos módulos para validar os centavos e exibir os valores em reais.
