// components/comercial/dadosRelatorio.ts — Lê do banco o que os relatórios usam (com paginação: o Supabase devolve no máx. 1000 por vez).
import { supabase } from "@/lib/supabase";
import type { AcessoR, ItemR, OrcR } from "@/lib/relatorio-comercial";

const LOTE = 1000;
const MAX = 50_000;

async function todos<T>(montar: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; de < MAX; de += LOTE) {
    const { data, error } = await montar(de, de + LOTE - 1);
    if (error) throw new Error(error.message);
    const lote = (data ?? []) as T[];
    out.push(...lote);
    if (lote.length < LOTE) break;
  }
  return out;
}

export type DadosRelatorio = { orcs: OrcR[]; itens: ItemR[]; acessos: AcessoR[]; nomes: Map<string, string> };

/** acessosDesde: ISO para limitar os acessos do catálogo ao período (são os registros mais numerosos) */
export async function carregarDadosRelatorio(acessosDesde: string | null): Promise<DadosRelatorio> {
  const [orcs, itens, acessos, serv, pac] = await Promise.all([
    todos<OrcR>((a, b) => supabase.from("com_orcamentos")
      .select("id, numero, status, origem, total_centavos, criado_em, enviado_em, visualizado_em, aprovado_em, convertido_em, utm, contato_nome, contato_empresa, versao_atual")
      .order("criado_em").range(a, b)),
    todos<ItemR>((a, b) => supabase.from("com_orcamento_itens").select("orcamento_id, nome, tipo, servico_id, pacote_id, quantidade, total_centavos").order("id").range(a, b)),
    todos<AcessoR>((a, b) => {
      let q = supabase.from("com_acessos").select("tipo, sessao, servico_id, pacote_id, utm, criado_em").in("tipo", ["catalogo_visita", "item_visto", "item_adicionado"]);
      if (acessosDesde) q = q.gte("criado_em", acessosDesde);
      return q.order("id").range(a, b);
    }),
    supabase.from("com_servicos").select("id, nome"),
    supabase.from("com_pacotes").select("id, nome"),
  ]);
  const nomes = new Map<string, string>();
  for (const r of [...((serv.data ?? []) as { id: string; nome: string }[]), ...((pac.data ?? []) as { id: string; nome: string }[])]) nomes.set(r.id, r.nome);
  return { orcs, itens, acessos, nomes };
}
