// app/api/proposta/pdf/route.ts — PDF da proposta.
//  ?token=...  → cliente (link público; última versão enviada)
//  ?id=...     → equipe logada (pré-visualização do estado atual)
import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { adminDb } from "@/lib/catalogo-server";
import { exigirEquipe } from "@/lib/comercial-server";
import { carregarProposta, origemPublica, STATUS_PUBLICOS } from "@/lib/proposta-server";
import { PropostaPDF } from "@/lib/pdf/PropostaPDF";
import { arquivo, qrPng, registrarFontes } from "@/lib/pdf/base";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const id = req.nextUrl.searchParams.get("id");
  let dados;
  if (id) {
    const g = await exigirEquipe();
    if ("resposta" in g) return g.resposta;
    dados = await carregarProposta(g.db, { id });
  } else if (token && /^[0-9a-f]{20,64}$/i.test(token)) {
    dados = await carregarProposta(adminDb(), { token });
    if (dados && (dados.atual.link_revogado || dados.atual.versao_atual < 1 || !STATUS_PUBLICOS.includes(dados.atual.status))) dados = null;
  }
  if (!dados) return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });

  const db = adminDb();
  const { data: cfg } = await db.from("com_config").select("valor").eq("chave", "empresa").maybeSingle();
  const e = ((cfg as { valor?: Record<string, string> } | null)?.valor ?? {});
  const link = `${origemPublica(req.nextUrl.origin)}/proposta/${dados.atual.token}`;
  const o = dados.orc;
  registrarFontes();
  const pdf = await renderToBuffer(PropostaPDF({
    d: {
      orc: {
        numero: o.numero, titulo: (o.titulo as string) ?? null, contato_nome: (o.contato_nome as string) ?? null, contato_empresa: (o.contato_empresa as string) ?? null,
        contato_cidade: (o.contato_cidade as string) ?? null, apresentacao: (o.apresentacao as string) ?? null, observacoes: (o.observacoes as string) ?? null,
        validade: o.validade, prazo_texto: (o.prazo_texto as string) ?? null, condicoes_pagamento: (o.condicoes_pagamento as string) ?? null,
        entrada_pct: Number(o.entrada_pct ?? 50), condicoes: (o.condicoes as string[]) ?? [], taxas: o.taxas ?? [], verba_midia_centavos: Number(o.verba_midia_centavos) || 0,
        subtotal_centavos: 0, economia_centavos: 0, desconto_centavos: 0, taxas_centavos: 0, total_centavos: dados.tot.total,
        tem_sob_orcamento: dados.tot.temSobOrcamento, tem_preco_variavel: dados.tot.temVariavel,
        emitido_em: String(o.emitido_em ?? o.enviado_em ?? new Date().toISOString()), versao: dados.versao || 1,
      },
      itens: dados.itens.map((i) => ({ ...i, entregaveis: i.entregaveis ?? [], componentes: i.componentes ?? [], desconto_centavos: i.desconto_centavos ?? 0 })),
      tot: dados.tot,
      empresa: { nome: e.nome || "MarketForge", cnpj: e.cnpj || "", email: e.email || "", whatsapp_texto: e.whatsapp_texto || "", instagram: e.instagram || "", cidade: e.cidade || "", endereco: e.endereco || "" },
      link, qr: await qrPng(link), logoBranca: arquivo("logo-branca.png"), topo: arquivo("comercial/pdf-topo.jpg"),
    },
  }));
  const nome = `Proposta-${o.numero}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${req.nextUrl.searchParams.get("baixar") ? "attachment" : "inline"}; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
