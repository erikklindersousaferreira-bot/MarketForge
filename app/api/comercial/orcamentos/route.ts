// app/api/comercial/orcamentos/route.ts — Salva um orçamento interno (cria ou atualiza).
// Os totais são SEMPRE recalculados aqui; o navegador só manda itens e ajustes.
import { NextRequest, NextResponse } from "next/server";
import { exigirEquipe, erro, texto } from "@/lib/comercial-server";
import { type ItemOrc, type StatusOrc, type Taxa, STATUS_ENVIADOS, STATUS_TRAVADOS, calcularOrcamento } from "@/lib/orcamento";

const centavos = (v: unknown, max = 1_000_000_000) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};

export async function POST(req: NextRequest) {
  const g = await exigirEquipe();
  if ("resposta" in g) return g.resposta;
  const { db } = g;

  let body: { orcamento?: Record<string, unknown>; itens?: unknown[]; criarCliente?: boolean };
  try { body = await req.json(); } catch { return erro("Dados inválidos."); }
  const o = body.orcamento ?? {};
  const brutos = Array.isArray(body.itens) ? body.itens : [];
  if (brutos.length > 200) return erro("Orçamento com itens demais.");

  // ── itens validados ──
  const itens: ItemOrc[] = [];
  for (const b of brutos as Record<string, unknown>[]) {
    const nome = texto(b.nome, 200);
    if (!nome) return erro("Todo item precisa de um nome.");
    const tipo = (["servico", "pacote", "personalizado"].includes(String(b.tipo)) ? b.tipo : "personalizado") as ItemOrc["tipo"];
    const tipoPreco = (["fixo", "a_partir", "sob_orcamento"].includes(String(b.tipo_preco)) ? b.tipo_preco : "fixo") as ItemOrc["tipo_preco"];
    const qtd = Math.round(Number(b.quantidade));
    if (!Number.isInteger(qtd) || qtd < 1 || qtd > 9999) return erro(`Quantidade inválida em "${nome}".`);
    const unit = b.preco_unit_centavos == null || b.preco_unit_centavos === "" ? null : centavos(b.preco_unit_centavos);
    if (b.preco_unit_centavos != null && b.preco_unit_centavos !== "" && unit == null) return erro(`Valor inválido em "${nome}".`);
    itens.push({
      chave: texto(b.chave, 40) || Math.random().toString(36).slice(2),
      tipo, tipo_preco: tipoPreco, nome,
      servico_id: tipo === "servico" ? texto(b.servico_id, 40) || null : null,
      pacote_id: tipo === "pacote" ? texto(b.pacote_id, 40) || null : null,
      descricao: texto(b.descricao, 3000) || null,
      entregaveis: Array.isArray(b.entregaveis) ? (b.entregaveis as unknown[]).map((x) => texto(x, 300)).filter(Boolean).slice(0, 40) : [],
      componentes: Array.isArray(b.componentes) ? (b.componentes as Record<string, unknown>[]).slice(0, 40).map((c) => ({ nome: texto(c.nome, 300), quantidade: Math.max(1, Math.round(Number(c.quantidade) || 1)) })) : [],
      preco_unit_centavos: unit,
      preco_original_centavos: centavos(b.preco_original_centavos),
      quantidade: qtd,
      desconto_centavos: centavos(b.desconto_centavos) ?? 0,
      aceita_desconto: b.aceita_desconto !== false && tipo !== "pacote",
    });
  }

  const taxas: Taxa[] = (Array.isArray(o.taxas) ? o.taxas : []).slice(0, 20).map((t: Record<string, unknown>) => ({
    descricao: texto(t.descricao, 120), tipo: t.tipo === "percentual" ? "percentual" : "valor",
    valor: t.tipo === "percentual" ? Math.min(300, Math.max(0, Number(t.valor) || 0)) : centavos(t.valor) ?? 0,
  }));
  const descontoTipo = o.desconto_tipo === "percentual" ? "percentual" : "valor";
  const descontoValor = descontoTipo === "percentual" ? Math.min(100, Math.max(0, Number(o.desconto_valor) || 0)) : centavos(o.desconto_valor) ?? 0;
  const entradaPct = Math.min(100, Math.max(0, Number(o.entrada_pct ?? 50)));
  const verba = centavos(o.verba_midia_centavos) ?? 0;

  const t = calcularOrcamento(itens, { desconto_tipo: descontoTipo, desconto_valor: descontoValor, taxas, entrada_pct: entradaPct, verba_midia_centavos: verba });

  // ── status ──
  const id = texto(o.id, 40) || null;
  let status: StatusOrc = "rascunho";
  let evento: string | null = null;
  if (id) {
    const { data: atual, error } = await db.from("com_orcamentos").select("status").eq("id", id).single();
    if (error || !atual) return erro("Orçamento não encontrado.", 404);
    const s = (atual as { status: StatusOrc }).status;
    if (STATUS_TRAVADOS.includes(s)) return erro("Este orçamento está fechado. Use \"Revisar orçamento\" para reabrir antes de editar.", 409);
    if (STATUS_ENVIADOS.includes(s)) { status = "aguardando_envio"; evento = "Proposta alterada depois do envio: uma nova versão será gerada no próximo envio"; }
    else if (s === "solicitacao") { status = "em_analise"; evento = "Solicitação do catálogo em análise pela equipe"; }
    else status = s;
  }

  // ── cliente novo (opcional) ──
  let clienteId = texto(o.cliente_id, 40) || null;
  if (!clienteId && body.criarCliente) {
    const nome = texto(o.contato_empresa, 150) || texto(o.contato_nome, 150);
    if (!nome) return erro("Informe o nome ou a empresa para cadastrar o cliente.");
    const { data: c, error } = await db.from("clientes").insert({
      nome, email: texto(o.contato_email, 150) || null, telefone: texto(o.contato_whatsapp, 30) || null, status: "prospecto",
    }).select("id").single();
    if (error) return erro(`Não foi possível cadastrar o cliente: ${error.message}`);
    clienteId = (c as { id: string }).id;
  }

  const validade = texto(o.validade, 10);
  const dataDesejada = texto(o.data_desejada, 10);
  const condicoes = (Array.isArray(o.condicoes) ? o.condicoes : []).map((c) => texto(c, 400)).filter(Boolean).slice(0, 40);

  const { data: novoId, error } = await db.rpc("com_salvar_orcamento", {
    p_orc: {
      id, status, cliente_id: clienteId,
      contato_nome: texto(o.contato_nome, 150), contato_empresa: texto(o.contato_empresa, 150),
      contato_whatsapp: texto(o.contato_whatsapp, 30), contato_email: texto(o.contato_email, 150), contato_cidade: texto(o.contato_cidade, 100),
      titulo: texto(o.titulo, 200), apresentacao: texto(o.apresentacao, 4000), observacoes: texto(o.observacoes, 4000),
      observacoes_internas: texto(o.observacoes_internas, 4000),
      data_desejada: /^\d{4}-\d{2}-\d{2}$/.test(dataDesejada) ? dataDesejada : "",
      validade: /^\d{4}-\d{2}-\d{2}$/.test(validade) ? validade : "",
      prazo_texto: texto(o.prazo_texto, 300), condicoes_pagamento: texto(o.condicoes_pagamento, 300),
      entrada_pct: entradaPct, condicoes, desconto_tipo: descontoTipo, desconto_valor: descontoValor, taxas,
      verba_midia_centavos: verba, subtotal_centavos: t.subtotal, economia_centavos: t.economiaPacotes,
      desconto_centavos: t.descontoGeral + t.descontoItens, taxas_centavos: t.totalTaxas, total_centavos: t.total,
      tem_sob_orcamento: t.temSobOrcamento, tem_preco_variavel: t.temVariavel,
    },
    p_itens: itens.map((it, k) => ({ ...it, total_centavos: t.linhas[k].total })),
    p_evento: evento,
  });
  if (error) {
    console.error("[orcamentos] salvar:", error);
    return erro(error.message.includes("com_salvar_orcamento") ? "Rode o arquivo etapa22-orcamentos.sql no Supabase." : `Não foi possível salvar: ${error.message}`, 500);
  }
  const { data: orc } = await db.from("com_orcamentos").select("id, numero, status").eq("id", novoId as string).single();
  return NextResponse.json({ ok: true, orcamento: orc, totais: t });
}
