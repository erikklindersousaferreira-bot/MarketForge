// app/api/comercial/orcamentos/acao/route.ts — Mudanças de status com histórico:
// enviar (gera versão), aprovar (registra aprovação), negociação, recusar, cancelar, revisar, duplicar
// controle do link público (desativar, reativar e gerar link novo) e excluir.
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { exigirEquipe, erro, texto } from "@/lib/comercial-server";
import { type StatusOrc, STATUS, hojeMais } from "@/lib/orcamento";

type Orc = Record<string, unknown> & { id: string; numero: string; status: StatusOrc; versao_atual: number; total_centavos: number; validade: string | null };

export async function POST(req: NextRequest) {
  const g = await exigirEquipe();
  if ("resposta" in g) return g.resposta;
  const { db, userId, papel } = g;

  let body: { id?: string; acao?: string; nome?: string; documento?: string; motivo?: string };
  try { body = await req.json(); } catch { return erro("Dados inválidos."); }
  const id = texto(body.id, 40);
  const acao = texto(body.acao, 30);
  if (!id || !acao) return erro("Informe o orçamento e a ação.");

  const { data: o, error: e1 } = await db.from("com_orcamentos").select("*").eq("id", id).single();
  if (e1 || !o) return erro("Orçamento não encontrado.", 404);
  const orc = o as Orc;
  const { data: itensData } = await db.from("com_orcamento_itens").select("*").eq("orcamento_id", id).order("ordem");
  const itens = (itensData ?? []) as Record<string, unknown>[];

  const evento = (tipo: string, descricao: string, dados?: unknown) =>
    db.from("com_eventos").insert({ orcamento_id: id, tipo, descricao, dados: dados ?? null, usuario_id: userId });

  async function mudarStatus(novo: StatusOrc, extra: Record<string, unknown> = {}) {
    const { error } = await db.from("com_orcamentos").update({ status: novo, ...extra }).eq("id", id);
    if (error) throw new Error(error.message);
  }

  /** Congela a proposta atual como nova versão */
  async function gerarVersao(): Promise<number> {
    const versao = (orc.versao_atual ?? 0) + 1;
    const { error } = await db.from("com_orcamento_versoes").insert({
      orcamento_id: id, versao, snapshot: { orcamento: orc, itens }, total_centavos: orc.total_centavos, criado_por: userId,
    });
    if (error) throw new Error(error.message);
    await db.from("com_orcamentos").update({ versao_atual: versao }).eq("id", id);
    return versao;
  }

  try {
    switch (acao) {
      case "enviar": {
        if (!itens.length) return erro("Adicione pelo menos um item antes de enviar.");
        if (itens.some((i) => i.preco_unit_centavos == null)) return erro("Há itens sob orçamento sem valor. Defina o valor antes de enviar a proposta.");
        if (!orc.contato_nome && !orc.contato_empresa && !orc.cliente_id) return erro("Informe para quem é a proposta.");
        if (["aprovado", "convertido", "cancelado", "recusado"].includes(orc.status)) return erro("Reabra o orçamento antes de enviar de novo.", 409);
        let validade = orc.validade;
        if (!validade) {
          const { data: cfg } = await db.from("com_config").select("valor").eq("chave", "pagamento").single();
          const dias = Number((cfg as { valor?: { validade_dias?: number } } | null)?.valor?.validade_dias) || 15;
          validade = hojeMais(dias);
          await db.from("com_orcamentos").update({ validade }).eq("id", id);
          orc.validade = validade;
        }
        const versao = await gerarVersao();
        await mudarStatus("enviado", { enviado_em: new Date().toISOString() });
        await evento("enviado", `Proposta marcada como enviada (versão ${versao})`, { versao, canal: texto(body.motivo, 40) || null });
        break;
      }
      case "aprovar": {
        const nome = texto(body.nome, 150);
        if (!nome) return erro("Informe quem aprovou.");
        if (["cancelado", "recusado", "convertido"].includes(orc.status)) return erro("Este orçamento não pode ser aprovado no status atual.", 409);
        if (itens.some((i) => i.preco_unit_centavos == null)) return erro("Há itens sem valor. Defina o valor antes de aprovar.");
        const versao = orc.versao_atual > 0 && orc.status !== "aguardando_envio" ? orc.versao_atual : await gerarVersao();
        const { error } = await db.from("com_aprovacoes").insert({
          orcamento_id: id, versao, nome_informado: nome, doc_informado: texto(body.documento, 30) || null, total_centavos: orc.total_centavos,
          condicoes: { entrada_pct: orc.entrada_pct, condicoes_pagamento: orc.condicoes_pagamento, condicoes: orc.condicoes, validade: orc.validade },
          user_agent: "registrado pela equipe",
        });
        if (error) throw new Error(error.message);
        await mudarStatus("aprovado", { aprovado_em: new Date().toISOString() });
        await evento("aprovado", `Aprovação registrada pela equipe — informada por ${nome} (versão ${versao})`, { versao });
        break;
      }
      case "negociacao":
      case "recusar":
      case "cancelar":
      case "revisar": {
        const mapa: Record<string, StatusOrc> = { negociacao: "negociacao", recusar: "recusado", cancelar: "cancelado", revisar: "em_analise" };
        const novo = mapa[acao];
        if (orc.status === "convertido") return erro("Orçamento já convertido em projeto.", 409);
        await mudarStatus(novo);
        const motivo = texto(body.motivo, 500);
        await evento(acao, `${STATUS[novo].rotulo}${motivo ? `: ${motivo}` : ""}`);
        break;
      }
      case "revogar_link": {
        await db.from("com_orcamentos").update({ link_revogado: true }).eq("id", id);
        await evento("link", "Link do cliente desativado");
        break;
      }
      case "reativar_link": {
        await db.from("com_orcamentos").update({ link_revogado: false }).eq("id", id);
        await evento("link", "Link do cliente reativado");
        break;
      }
      case "novo_link": {
        // o link antigo deixa de funcionar na hora
        const { error } = await db.from("com_orcamentos").update({ token: randomBytes(18).toString("hex"), link_revogado: false }).eq("id", id);
        if (error) throw new Error(error.message);
        await evento("link", "Link do cliente trocado (o anterior não abre mais)");
        break;
      }
      case "duplicar": {
        const copia: Record<string, unknown> = { ...orc };
        for (const k of ["id", "numero", "token", "link_revogado", "status", "versao_atual", "enviado_em", "visualizado_em", "aprovado_em",
          "convertido_em", "conversao", "criado_em", "atualizado_em", "criado_por", "utm"]) delete copia[k];
        const { data: novo, error } = await db.from("com_orcamentos").insert({ ...copia, origem: "interno", status: "rascunho", criado_por: userId, validade: null }).select("id, numero").single();
        if (error || !novo) throw new Error(error?.message ?? "Falha ao duplicar");
        const nid = (novo as { id: string; numero: string }).id;
        if (itens.length) {
          const { error: e2 } = await db.from("com_orcamento_itens").insert(itens.map((i) => {
            const c = { ...i, orcamento_id: nid }; delete (c as Record<string, unknown>).id; return c;
          }));
          if (e2) throw new Error(e2.message);
        }
        await db.from("com_eventos").insert({ orcamento_id: nid, tipo: "criado", descricao: `Duplicado de ${orc.numero}`, usuario_id: userId });
        return NextResponse.json({ ok: true, novoId: nid });
      }
      case "excluir": {
        // aprovado/convertido têm valor financeiro registrado: só o administrador apaga
        if (["aprovado", "convertido"].includes(orc.status) && papel !== "admin") return erro("Só o administrador pode excluir uma proposta aprovada.", 403);
        // itens, versões, histórico, aprovações e acessos saem juntos (ON DELETE CASCADE).
        // Cliente, cobranças e tarefas criados na conversão continuam nos seus módulos.
        const { error } = await db.from("com_orcamentos").delete().eq("id", id);
        if (error) throw new Error(error.message);
        return NextResponse.json({ ok: true, excluido: true });
      }
      default:
        return erro("Ação desconhecida.");
    }
  } catch (e) {
    console.error("[orcamentos/acao]", acao, e);
    return erro(e instanceof Error ? e.message : "Erro inesperado.", 500);
  }
  return NextResponse.json({ ok: true });
}
