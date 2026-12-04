// app/api/proposta/acao/route.ts — Ações do cliente no link público da proposta (sem login).
//  visualizar → registra o acesso real (chamado pelo navegador, então robôs de prévia não contam)
//  aprovar    → aprovação com confirmação explícita, presa à versão que o cliente está vendo
//  ajuste     → pedido de ajuste com a mensagem do cliente
// Tudo pelo token; a equipe logada não gera visualização.
import { NextRequest, NextResponse } from "next/server";
import { adminDb, hashIp, ipDaRequisicao } from "@/lib/catalogo-server";
import { texto } from "@/lib/comercial-server";
import { reais } from "@/lib/comercial";
import { STATUS_APROVAVEIS, dataBR, vencido, whatsDigitos, type StatusOrc } from "@/lib/orcamento";
import { avisarEquipe, carregarProposta, ehEquipe, TOKEN_OK } from "@/lib/proposta-server";

export const runtime = "nodejs";

const ROBO = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|curl|wget|headless/i;
const resp = (dados: Record<string, unknown>, status = 200) => NextResponse.json(dados, { status });
const falha = (error: string, status = 400) => resp({ error }, status);

export async function POST(req: NextRequest) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return falha("Dados inválidos."); }
  const acao = texto(b.acao, 20);
  const token = texto(b.token, 80);
  if (!TOKEN_OK.test(token)) return falha("Proposta não encontrada.", 404);

  const db = adminDb();
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 300);
  const ipHash = hashIp(ipDaRequisicao(req.headers));

  const dados = await carregarProposta(db, { token });
  if (!dados || dados.atual.versao_atual < 1) return falha("Proposta não encontrada.", 404);
  const atual = dados.atual;
  if (atual.link_revogado) return falha("Este link foi desativado. Fale com a gente pelo WhatsApp.", 410);
  const id = atual.id;
  const numero = atual.numero;
  const url = `/comercial/orcamentos/${id}`;
  const quem = String(atual.contato_empresa || atual.contato_nome || "O cliente");

  // limite simples por IP para ações que escrevem
  async function limite(max: number) {
    const umaHora = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("com_acessos").select("id", { count: "exact", head: true })
      .eq("tipo", "proposta_acao").eq("ip_hash", ipHash).gte("criado_em", umaHora);
    return (count ?? 0) >= max;
  }
  const marcarAcao = () => db.from("com_acessos").insert({ tipo: "proposta_acao", orcamento_id: id, ip_hash: ipHash });

  async function whatsEmpresa() {
    const { data } = await db.from("com_config").select("valor").eq("chave", "empresa").maybeSingle();
    const e = ((data as { valor?: Record<string, string> } | null)?.valor ?? {});
    return { numero: whatsDigitos(e.whatsapp), nome: e.nome || "MarketForge" };
  }

  try {
    switch (acao) {
      /* ───────── acesso ───────── */
      case "visualizar": {
        if (ROBO.test(ua) || b.previa) return resp({ ok: true });
        if (await ehEquipe()) return resp({ ok: true, equipe: true });
        const sessao = texto(b.sessao, 60) || null;
        // um registro por sessão a cada 30 min (evita inflar números com recarregamentos)
        const meiaHora = new Date(Date.now() - 1800_000).toISOString();
        let repetido = false;
        if (sessao) {
          const { count } = await db.from("com_acessos").select("id", { count: "exact", head: true })
            .eq("tipo", "proposta_visita").eq("orcamento_id", id).eq("sessao", sessao).gte("criado_em", meiaHora);
          repetido = (count ?? 0) > 0;
        }
        if (!repetido) await db.from("com_acessos").insert({ tipo: "proposta_visita", orcamento_id: id, sessao, ip_hash: ipHash });

        // primeira abertura desta versão: enviado → visualizado (condicional para não sobrescrever outra mudança)
        if (atual.status === "enviado") {
          const { data: mudou } = await db.from("com_orcamentos")
            .update({ status: "visualizado", visualizado_em: new Date().toISOString() })
            .eq("id", id).eq("status", "enviado").select("id");
          if (mudou && mudou.length) {
            await db.from("com_eventos").insert({ orcamento_id: id, tipo: "visualizado", descricao: `Cliente abriu a proposta (versão ${atual.versao_atual})`, dados: { versao: atual.versao_atual } });
            await avisarEquipe(db, `Proposta ${numero} visualizada`, `${quem} abriu a proposta agora.`, url);
          }
        }
        return resp({ ok: true });
      }

      /* ───────── aprovação ───────── */
      case "aprovar": {
        if (await limite(12)) return falha("Muitas tentativas em pouco tempo. Fale com a gente pelo WhatsApp.", 429);
        const nome = texto(b.nome, 150);
        const doc = texto(b.documento, 30);
        const docDig = doc.replace(/\D/g, "");
        const versao = Math.round(Number(b.versao));
        if (b.aceite !== true) return falha("Marque a confirmação para aprovar.");
        if (nome.length < 3) return falha("Informe seu nome completo.");
        if (doc && docDig.length !== 11 && docDig.length !== 14) return falha("CPF ou CNPJ incompleto. Se preferir, deixe em branco.");
        if (versao !== atual.versao_atual) return falha("Esta proposta foi atualizada. Recarregue a página para ver a versão nova.", 409);
        if (atual.status === "aprovado" || atual.status === "convertido") return falha("Esta proposta já foi aprovada.", 409);
        if (!STATUS_APROVAVEIS.includes(atual.status)) return falha(
          atual.status === "aguardando_envio" || atual.status === "em_analise"
            ? "Estamos atualizando esta proposta. Você recebe a nova versão em breve."
            : "Esta proposta não pode mais ser aprovada. Fale com a gente pelo WhatsApp.", 409);
        if (vencido(atual.validade, atual.status)) return falha("O prazo desta proposta terminou. Peça uma proposta atualizada.", 409);
        if (dados.tot.temSobOrcamento) return falha("Esta proposta tem itens sem valor definido. Fale com a gente pelo WhatsApp.", 409);

        const anterior = atual.status as StatusOrc;
        const agora = new Date().toISOString();
        // trava: só aprova se continua no mesmo status e na mesma versão (evita aprovação dupla)
        const { data: mudou, error: e1 } = await db.from("com_orcamentos")
          .update({ status: "aprovado", aprovado_em: agora })
          .eq("id", id).eq("status", anterior).eq("versao_atual", versao).select("id");
        if (e1) throw new Error(e1.message);
        if (!mudou || !mudou.length) return falha("A proposta mudou enquanto você aprovava. Recarregue a página.", 409);

        const o = dados.orc;
        const { error: e2 } = await db.from("com_aprovacoes").insert({
          orcamento_id: id, versao, nome_informado: nome, doc_informado: docDig || null, total_centavos: dados.tot.total,
          condicoes: {
            origem: "link", entrada_pct: Number(o.entrada_pct ?? 50), entrada_centavos: dados.tot.entrada, restante_centavos: dados.tot.restante,
            verba_midia_centavos: dados.tot.verbaMidia, condicoes_pagamento: o.condicoes_pagamento ?? null, prazo: o.prazo_texto ?? null,
            condicoes: o.condicoes ?? [], validade: o.validade ?? null,
            itens: dados.itens.map((i) => ({ nome: i.nome, quantidade: i.quantidade, total_centavos: i.total_centavos })),
          },
          ip_hash: ipHash, user_agent: ua || null,
        });
        if (e2) {
          await db.from("com_orcamentos").update({ status: anterior, aprovado_em: null }).eq("id", id);
          throw new Error(e2.message);
        }
        await Promise.all([
          marcarAcao(),
          db.from("com_eventos").insert({ orcamento_id: id, tipo: "aprovado", descricao: `Cliente aprovou pelo link — ${nome} (versão ${versao}, ${reais(dados.tot.total)})`, dados: { versao, total: dados.tot.total, origem: "link" } }),
        ]);
        await avisarEquipe(db, `Proposta ${numero} aprovada`, `${nome} aprovou ${reais(dados.tot.total)} pelo link.`, url);

        const emp = await whatsEmpresa();
        const msg = [
          `Olá, ${emp.nome}! Acabei de aprovar a proposta *${numero}*.`, "",
          `Investimento: *${reais(dados.tot.total)}*`,
          dados.tot.entrada > 0 ? `Entrada: ${reais(dados.tot.entrada)}` : "",
          `Aprovado por: ${nome}`, "", "Como seguimos?",
        ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "").join("\n");
        return resp({ ok: true, aprovado_em: agora, whatsapp: emp.numero, mensagem: msg });
      }

      /* ───────── pedido de ajuste ───────── */
      case "ajuste": {
        if (await limite(12)) return falha("Muitas tentativas em pouco tempo. Fale com a gente pelo WhatsApp.", 429);
        const mensagem = texto(b.mensagem, 1500);
        const nome = texto(b.nome, 120);
        if (mensagem.length < 5) return falha("Conte o que você gostaria de ajustar.");
        const permitidos: StatusOrc[] = [...STATUS_APROVAVEIS, "expirado"];
        if (!permitidos.includes(atual.status)) return falha(
          atual.status === "aprovado" || atual.status === "convertido" ? "Esta proposta já foi aprovada. Fale com a gente pelo WhatsApp." :
          atual.status === "aguardando_envio" || atual.status === "em_analise" ? "Já estamos atualizando esta proposta. Você recebe a nova versão em breve." :
          "Esta proposta foi encerrada. Fale com a gente pelo WhatsApp.", 409);

        const { error } = await db.from("com_orcamentos").update({ status: "alteracao_solicitada" }).eq("id", id).eq("status", atual.status);
        if (error) throw new Error(error.message);
        await Promise.all([
          marcarAcao(),
          db.from("com_eventos").insert({ orcamento_id: id, tipo: "alteracao_solicitada", descricao: `Cliente pediu ajuste${nome ? ` (${nome})` : ""}: ${mensagem}`, dados: { versao: atual.versao_atual, mensagem, nome: nome || null } }),
        ]);
        await avisarEquipe(db, `Ajuste pedido na ${numero}`, `${quem}: ${mensagem.slice(0, 140)}${mensagem.length > 140 ? "…" : ""}`, url);

        const emp = await whatsEmpresa();
        const msg = [`Olá, ${emp.nome}! Pedi um ajuste na proposta *${numero}*:`, "", mensagem].join("\n");
        return resp({ ok: true, whatsapp: emp.numero, mensagem: msg, em: dataBR(new Date().toISOString()) });
      }

      default:
        return falha("Ação desconhecida.");
    }
  } catch (e) {
    console.error("[proposta/acao]", acao, e);
    return falha("Não foi possível concluir agora. Tente de novo em instantes.", 500);
  }
}
