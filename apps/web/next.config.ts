import type { NextConfig } from "next";

// Endereço da API. Em desenvolvimento, a web repassa /v1/* para ela, e os cookies ficam no endereço da web
// (docs/CONTRATO-LOGIN.md). O caminho é o mesmo dos dois lados para o cookie de renovação (Path=/v1/auth) valer.
const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:3333";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/v1/:path*", destination: `${apiOrigin}/v1/:path*` }];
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
