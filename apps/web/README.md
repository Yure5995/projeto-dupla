# Web do Rumo

A interface em Next.js App Router usa TypeScript e os pacotes compartilhados. A prévia apresenta as cinco abas com dados de exemplo e abre sem backend, banco ou arquivo de ambiente.

## Rodar no CMD do Windows

Use Node.js 24. A partir da raiz do repositório, rode:

```cmd
pnpm install --frozen-lockfile
pnpm --filter @rumo/web dev
```

Abra http://127.0.0.1:3000. O script monta os pacotes compartilhados antes de iniciar o Next.js.

Na aba **Mais**, use **Experimentar o login** para abrir a prévia da tarefa #17. Use um e-mail fictício e, quando for solicitado, o código exibido na própria tela. A prévia inclui cadastro, entrada com senha, entrada simulada com Google e saída. A integração com os provedores e o backend depende do contrato compartilhado.

Na aba **Mais**, a seção **Privacidade e termos** abre os Termos de uso, a Política de privacidade e a página **Que dados guardamos** (tarefa #19). Os textos ainda são rascunho e ficam em `src/legal/content.ts`, com a versão de cada documento. Para ver o aceite dos termos e a declaração de 18 anos, crie uma conta na prévia do login ou entre por código com um e-mail que comece com `novo`.

O manifesto e os ícones definem a base do PWA. O cache para uso sem internet fica para a etapa posterior prevista nos requisitos.

