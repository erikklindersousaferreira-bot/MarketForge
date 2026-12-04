// app/catalogo/page.tsx — Catálogo público (sem login). Dados montados no servidor, só o que é público.
import type { Metadata, Viewport } from "next";
import "./catalogo.css";
import { carregarCatalogo } from "@/lib/catalogo-server";
import { createServerClient } from "@/lib/supabase-server";
import { CatalogoCliente } from "@/components/catalogo/CatalogoCliente";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Catálogo de serviços | MarketForge",
  description: "Marketing, produção audiovisual, drone, design e tecnologia em Marabá. Escolha os serviços e monte seu orçamento na hora.",
  openGraph: {
    title: "Catálogo de serviços | MarketForge",
    description: "Escolha os serviços que sua empresa precisa e monte um orçamento personalizado.",
    images: ["/icon-512.png"],
  },
};
export const viewport: Viewport = { themeColor: "#101010", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function CatalogoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  let previa = false;
  if (params.previa) {
    // pré-visualização só para a equipe logada
    try {
      const supabase = await createServerClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase.from("usuarios").select("papel").eq("id", user.id).single();
        previa = ["admin", "equipe"].includes((data as { papel?: string } | null)?.papel ?? "");
      }
    } catch { previa = false; }
  }
  try {
    const dados = await carregarCatalogo();
    return <CatalogoCliente dados={dados} previa={previa} />;
  } catch (e) {
    console.error("[catalogo]", e);
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#101010", color: "#fff", fontFamily: "sans-serif", padding: 24, textAlign: "center" }}>
        <div><h1 style={{ fontSize: 24, marginBottom: 8 }}>Catálogo indisponível no momento</h1><p style={{ opacity: .7 }}>Tente de novo em alguns minutos.</p></div>
      </div>
    );
  }
}
