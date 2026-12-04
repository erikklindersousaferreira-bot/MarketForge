// app/api/catalogo/evento/route.ts — Registra visitas e interações no catálogo (para os relatórios).
// Não guarda dados pessoais: só o tipo, o item, a sessão anônima, a origem (UTM) e um hash do IP.
import { NextRequest, NextResponse } from "next/server";
import { adminDb, hashIp, ipDaRequisicao } from "@/lib/catalogo-server";
import { texto } from "@/lib/comercial-server";

const TIPOS = new Set(["catalogo_visita", "item_visto", "item_adicionado", "item_removido"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const tipo = texto(b.tipo, 30);
    if (!TIPOS.has(tipo)) return NextResponse.json({ ok: false }, { status: 400 });
    const db = adminDb();
    const ipHash = hashIp(ipDaRequisicao(req.headers));
    const dezMin = new Date(Date.now() - 600_000).toISOString();
    const { count } = await db.from("com_acessos").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("criado_em", dezMin);
    if ((count ?? 0) > 300) return NextResponse.json({ ok: true }); // limite silencioso
    const servico = UUID.test(String(b.servico_id ?? "")) ? b.servico_id : null;
    const pacote = UUID.test(String(b.pacote_id ?? "")) ? b.pacote_id : null;
    const utm = b.utm && typeof b.utm === "object" ? Object.fromEntries(Object.entries(b.utm as Record<string, unknown>).slice(0, 8).map(([k, v]) => [texto(k, 30), texto(v, 120)])) : null;
    await db.from("com_acessos").insert({ tipo, servico_id: servico, pacote_id: pacote, sessao: texto(b.sessao, 60) || null, utm, ip_hash: ipHash });
  } catch { /* nunca atrapalha o cliente */ }
  return NextResponse.json({ ok: true });
}
