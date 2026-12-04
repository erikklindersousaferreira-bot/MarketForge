// lib/proposta-server.ts — Carrega a proposta como o cliente deve ver (somente no servidor).
// Pelo link público vale a ÚLTIMA VERSÃO ENVIADA (cópia congelada); pela equipe, o estado atual.
import type { SupabaseClient } from "@supabase/supabase-js";
import { calcularOrcamento, STATUS_PUBLICOS, type ItemOrc, type StatusOrc, type Taxa } from "@/lib/orcamento";
import { createServerClient } from "@/lib/supabase-server";

export type OrcRow = Record<string, unknown> & {
  id: string; numero: string; token: string; status: StatusOrc; link_revogado: boolean; versao_atual: number;
  entrada_pct: number; desconto_tipo: "valor" | "percentual"; desconto_valor: number; taxas: Taxa[]; verba_midia_centavos: number;
  validade: string | null; enviado_em: string | null; criado_em: string;
};
export type ItemRow = Record<string, unknown> & {
  tipo: ItemOrc["tipo"]; nome: string; descricao: string | null; entregaveis: string[]; componentes: { nome: string; quantidade: number }[];
  tipo_preco: ItemOrc["tipo_preco"]; preco_unit_centavos: number | null; preco_original_centavos: number | null; quantidade: number; desconto_centavos: number; total_centavos: number;
};

export { STATUS_PUBLICOS };

/** Token público: só hexadecimal (evita consultas com lixo) */
export const TOKEN_OK = /^[0-9a-f]{20,64}$/i;

export async function carregarProposta(db: SupabaseClient, chave: { token: string } | { id: string }) {
  const q = db.from("com_orcamentos").select("*");
  const { data } = "token" in chave ? await q.eq("token", chave.token).maybeSingle() : await q.eq("id", chave.id).maybeSingle();
  if (!data) return null;
  const atual = data as OrcRow;
  let orc: OrcRow = atual;
  let itens: ItemRow[];
  let versao = atual.versao_atual;

  if ("token" in chave && atual.versao_atual > 0) {
    const { data: v } = await db.from("com_orcamento_versoes").select("versao, snapshot, criado_em").eq("orcamento_id", atual.id).eq("versao", atual.versao_atual).maybeSingle();
    const snap = (v as { snapshot?: { orcamento: OrcRow; itens: ItemRow[] }; versao: number; criado_em: string } | null);
    if (snap?.snapshot) {
      // dados comerciais congelados da versão; status, link e datas vêm do registro atual
      orc = { ...snap.snapshot.orcamento, id: atual.id, token: atual.token, status: atual.status, link_revogado: atual.link_revogado,
        versao_atual: atual.versao_atual, enviado_em: atual.enviado_em, emitido_em: snap.criado_em } as OrcRow;
      itens = snap.snapshot.itens;
      versao = snap.versao;
    } else {
      const { data: it } = await db.from("com_orcamento_itens").select("*").eq("orcamento_id", atual.id).order("ordem");
      itens = (it ?? []) as ItemRow[];
    }
  } else {
    const { data: it } = await db.from("com_orcamento_itens").select("*").eq("orcamento_id", atual.id).order("ordem");
    itens = (it ?? []) as ItemRow[];
  }
  itens = [...itens].sort((a, b) => Number(a.ordem ?? 0) - Number(b.ordem ?? 0));

  const tot = calcularOrcamento(itens.map((i, k) => ({
    chave: String(k), tipo: i.tipo, servico_id: null, pacote_id: null, nome: i.nome, descricao: i.descricao, entregaveis: i.entregaveis ?? [],
    componentes: i.componentes ?? [], tipo_preco: i.tipo_preco, preco_unit_centavos: i.preco_unit_centavos, preco_original_centavos: i.preco_original_centavos,
    quantidade: i.quantidade, desconto_centavos: i.desconto_centavos ?? 0, aceita_desconto: i.tipo !== "pacote" && (i.desconto_centavos ?? 0) === 0,
  })), {
    desconto_tipo: orc.desconto_tipo, desconto_valor: Number(orc.desconto_valor) || 0, taxas: orc.taxas ?? [],
    entrada_pct: Number(orc.entrada_pct ?? 50), verba_midia_centavos: Number(orc.verba_midia_centavos) || 0,
  });
  return { atual, orc, itens, tot, versao };
}

export function origemPublica(reqOrigin: string): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || reqOrigin).replace(/\/$/, "");
}

/** Quem está abrindo é da equipe logada? (acesso da equipe não conta como visualização do cliente) */
export async function ehEquipe(): Promise<boolean> {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data } = await supabase.from("usuarios").select("papel").eq("id", user.id).single();
    return ["admin", "equipe"].includes((data as { papel?: string } | null)?.papel ?? "");
  } catch { return false; }
}

/** Avisa a equipe nas notificações do sistema */
export async function avisarEquipe(db: SupabaseClient, titulo: string, mensagem: string, url: string) {
  const { data: equipe } = await db.from("usuarios").select("id, papel, ativo").in("papel", ["admin", "equipe"]);
  const destinos = ((equipe ?? []) as { id: string; ativo: boolean | null }[]).filter((u) => u.ativo !== false);
  if (!destinos.length) return;
  const r = await db.from("notificacoes").insert(destinos.map((u) => ({ usuario_id: u.id, tipo: "comercial", titulo, mensagem, url })));
  if (r.error) await db.from("notificacoes").insert(destinos.map((u) => ({ usuario_id: u.id, tipo: "info", titulo, mensagem, url })));
}
