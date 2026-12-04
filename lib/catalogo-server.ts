// lib/catalogo-server.ts — Monta o catálogo público no servidor (service role), liberando só o que é público.
// NUNCA importar em componentes do navegador.
import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-server";
import { analisarPacote, valorUnitarioPacote, type Pacote, type PacoteItem, type Servico } from "@/lib/comercial";
import type { CatalogoPublico, CatPacote, CatServico } from "@/lib/catalogo";

export function adminDb(): SupabaseClient {
  return createAdminClient() as unknown as SupabaseClient;
}

/** Hash do IP (não guardamos o IP em si) */
export function hashIp(ip: string | null): string {
  return createHash("sha256").update(`mf-comercial:${ip ?? "?"}`).digest("hex").slice(0, 32);
}

export function ipDaRequisicao(headers: Headers): string | null {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || null;
}

export async function carregarCatalogo(db: SupabaseClient = adminDb()): Promise<CatalogoPublico> {
  const [cfg, cats, servs, pacs, itens, port] = await Promise.all([
    db.from("com_config").select("chave, valor"),
    db.from("com_categorias").select("id, slug, nome, descricao, icone, ordem, ativo").eq("ativo", true).order("ordem"),
    db.from("com_servicos").select("*").order("ordem"),
    db.from("com_pacotes").select("*").eq("ativo", true).eq("publico", true).is("arquivado_em", null).order("ordem"),
    db.from("com_pacote_itens").select("*").order("ordem"),
    db.from("com_portfolio").select("id, titulo, tipo, url, capa_url, servico_id, pacote_id, ordem").eq("publico", true).order("ordem"),
  ]);
  const m = new Map(((cfg.data ?? []) as { chave: string; valor: Record<string, unknown> }[]).map((r) => [r.chave, r.valor]));
  const cat = (m.get("catalogo") ?? {}) as Record<string, unknown>;
  const emp = (m.get("empresa") ?? {}) as Record<string, unknown>;
  const pag = (m.get("pagamento") ?? {}) as Record<string, unknown>;
  const mostrar = cat.mostrar_precos !== false;

  const todosServicos = (servs.data ?? []) as Servico[];
  const mapaServ = new Map(todosServicos.map((s) => [s.id, s]));
  const categorias = ((cats.data ?? []) as { id: string; slug: string; nome: string; descricao: string | null; icone: string }[])
    .map(({ id, slug, nome, descricao, icone }) => ({ id, slug, nome, descricao, icone }));
  const catIds = new Set(categorias.map((c) => c.id));

  const servicos: CatServico[] = todosServicos
    .filter((s) => s.ativo && s.publico && !s.arquivado_em && (!s.categoria_id || catIds.has(s.categoria_id)))
    .map((s) => ({
      id: s.id, categoria_id: s.categoria_id, nome: s.nome, descricao_curta: s.descricao_curta, descricao: s.descricao,
      tipo_preco: s.tipo_preco, preco: mostrar && s.tipo_preco !== "sob_orcamento" ? s.preco_centavos : null,
      unidade: s.unidade, prazo: s.prazo, icone: s.icone, imagem_url: s.imagem_url,
      entregaveis: s.entregaveis ?? [], beneficios: s.beneficios ?? [], condicoes: s.condicoes ?? [],
      destaque: s.destaque, qtd_min: s.qtd_min ?? 1, qtd_max: s.qtd_max,
    }));

  const todosItens = (itens.data ?? []) as PacoteItem[];
  const pacotes: CatPacote[] = ((pacs.data ?? []) as Pacote[])
    .filter((p) => !p.categoria_id || catIds.has(p.categoria_id))
    .map((p) => {
      const its = todosItens.filter((i) => i.pacote_id === p.id).sort((a, b) => a.ordem - b.ordem);
      // pacote com serviço inativo ou arquivado não vai para o catálogo
      if (its.some((i) => i.servico_id && (!mapaServ.get(i.servico_id)?.ativo || mapaServ.get(i.servico_id)?.arquivado_em))) return null;
      const a = analisarPacote(p, its, mapaServ);
      const unit = valorUnitarioPacote(p, its);
      return {
        id: p.id, categoria_id: p.categoria_id, nome: p.nome, descricao: p.descricao, publico_alvo: p.publico_alvo,
        tipo_preco: p.tipo_preco, preco: mostrar ? p.preco_centavos : null,
        preco_original: mostrar && a.vantajoso ? a.individualCentavos : null,
        economia: mostrar && a.vantajoso ? a.economiaCentavos : 0, economia_pct: mostrar && a.vantajoso ? a.economiaPct : 0,
        unitario: mostrar && unit ? { qtd: unit.qtd, valor: unit.unitCentavos } : null,
        componentes: its.map((i) => ({ nome: i.descricao || mapaServ.get(i.servico_id ?? "")?.nome || "Item", qtd: i.quantidade, servico_id: i.servico_id })),
        servicos: its.filter((i) => i.servico_id).map((i) => ({ id: i.servico_id!, qtd: i.quantidade })),
        beneficios: p.beneficios ?? [], condicoes: p.condicoes ?? [], prazo: p.prazo, destaque: p.destaque, premium: p.premium, imagem_url: p.imagem_url,
      } as CatPacote;
    })
    .filter((x): x is CatPacote => !!x);

  return {
    ativo: cat.ativo !== false,
    mostrarPrecos: mostrar,
    titulo: String(cat.titulo || "Grandes projetos começam com as escolhas certas."),
    texto: String(cat.texto || ""),
    capaUrl: String(cat.capa_url || ""),
    empresa: {
      nome: String(emp.nome || "MarketForge"), whatsapp: String(emp.whatsapp || ""), whatsapp_texto: String(emp.whatsapp_texto || ""),
      instagram: String(emp.instagram || ""), cidade: String(emp.cidade || ""), email: String(emp.email || ""),
    },
    pagamento: { entrada_pct: Number(pag.entrada_pct ?? 50), texto: String(pag.texto || "") },
    condicoes: ((m.get("condicoes") as unknown as string[]) ?? []).filter(Boolean),
    categorias: categorias.filter((c) => servicos.some((s) => s.categoria_id === c.id) || pacotes.some((p) => p.categoria_id === c.id)),
    servicos,
    pacotes,
    portfolio: ((port.data ?? []) as CatalogoPublico["portfolio"]),
  };
}
