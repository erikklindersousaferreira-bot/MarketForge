// app/api/catalogo/pdf/route.ts — PDF do catálogo completo, gerado na hora com os preços atuais
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { carregarCatalogo } from "@/lib/catalogo-server";
import { origemPublica } from "@/lib/proposta-server";
import { CatalogoPDF } from "@/lib/pdf/CatalogoPDF";
import { arquivo, qrPng, registrarFontes } from "@/lib/pdf/base";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const cat = await carregarCatalogo();
  if (!cat.ativo && !req.nextUrl.searchParams.get("previa")) return NextResponse.json({ error: "Catálogo indisponível." }, { status: 404 });
  const link = `${origemPublica(req.nextUrl.origin)}/catalogo?utm_source=pdf`;
  registrarFontes();
  const pdf = await renderToBuffer(CatalogoPDF({
    d: {
      cat, link, qr: await qrPng(link), ano: new Date().getFullYear(),
      logoBranca: arquivo("logo-branca.png"), logoEscura: arquivo("logo-escura.png"),
      capa: arquivo("comercial/pdf-capa.jpg"), topo: arquivo("comercial/pdf-topo.jpg"),
    },
  }));
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${req.nextUrl.searchParams.get("baixar") ? "attachment" : "inline"}; filename="Catalogo-MarketForge.pdf"`,
      "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
    },
  });
}
