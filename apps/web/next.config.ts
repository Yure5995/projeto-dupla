import type { NextConfig } from "next";

// Endereço da API. A web repassa /api/* para ela, e os cookies ficam no endereço da web (docs/CONTRATO-LOGIN.md).
// A API roda com AUTH_COOKIE_PATH_PREFIX=/api, então o cookie de renovação vai com Path=/api/v1/auth.
const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:3333";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // O botão do Next no `pnpm dev` cobre a aba Início na barra de baixo, e o role="status" dele confunde os
  // testes de ponta a ponta. Os erros continuam aparecendo na tela.
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
        ],
      },
    ];
  },
};

export default config;
