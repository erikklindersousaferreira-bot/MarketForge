import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  // Geração de PDF no servidor (Central Comercial)
  serverExternalPackages: ["@react-pdf/renderer"],
  // Fontes e imagens lidas do disco pelas rotas de PDF precisam ir junto no deploy da Vercel
  outputFileTracingIncludes: {
    "/api/proposta/pdf": ["./public/comercial/fontes/**", "./public/comercial/pdf-*.jpg", "./public/logo-branca.png", "./public/logo-escura.png"],
    "/api/catalogo/pdf": ["./public/comercial/fontes/**", "./public/comercial/pdf-*.jpg", "./public/logo-branca.png", "./public/logo-escura.png"],
  },
};

export default nextConfig;
