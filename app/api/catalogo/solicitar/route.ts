// app/api/catalogo/solicitar/route.ts — Pedido de orçamento feito pelo cliente no catálogo público.
// Regras: preços SEMPRE do banco (nunca do navegador), anti-spam (campo isca, tempo mínimo e limite por IP),
// registra tudo antes do cliente ir para o WhatsApp e avisa a equipe dentro do sistema.
import { NextRequest, NextResponse } from "next/server";
import { adminDb, carregarCatalogo, hashIp, ipDaRequisicao } from "@/lib/catalogo-server";
import { calcularOrcamento, type ItemOrc, dataBR, whatsDigitos } from "@/lib/orcamento";
import { reais } from "@/lib/comercial";
import { texto } from "@/lib/comercial-server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400 }); }

  // ── anti-spam ──
  if (texto(b.site, 100)) return NextResponse.json({ ok: true, numero: "—" }); // isca preenchida por robô
  const aberto = Number(b.abertoEm);
  if (!Number.isFinite(aberto) || Date.now() - aberto < 4000) return NextResponse.json({ error: "Aguarde um instante e tente de novo." }, { status: 429 });

  const db = adminDb();
  const ipHash = hashIp(ipDaRequisicao(req.headers));
  const umaHora = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("com_acessos").select("id", { count: "exact", head: true }).eq("tipo", "solicitacao").eq("ip_hash", ipHash).gte("criado_em", umaHora);
  if ((count ?? 0) >= 5) return NextResponse.json({ error: "Muitas solicitações em pouco tempo. Fale com a gente pelo WhatsApp." }, { status: 429 });

  // ── dados do cliente ──
  const nome = texto(b.nome, 120), empresa = texto(b.empresa, 120), cidade = texto(b.cidade, 80);
  const whatsapp = texto(b.whatsapp, 30), email = texto(b.email, 150), obs = texto(b.observacoes, 2000);
  const data = texto(b.dataDesejada, 10);
  const digitos = whatsapp.replace(/\D/g, "");
  if (nome.length < 2) return NextResponse.json({ error: "Informe seu nome." }, { status: 400 });
  if (digitos.length < 10 || digitos.length > 13) return NextResponse.json({ error: "Informe um WhatsApp válido com DDD." }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "E-mail inválido." }, { status: 400 });
  if (b.consentimento !== true) return NextResponse.json({ error: "Confirme que podemos usar seus dados para responder este orçamento." }, { status: 400 });

  // ── itens: preços do banco ──
  const cat = await carregarCatalogo(db);
  if (!cat.ativo) return NextResponse.json({ error: "O catálogo está temporariamente indisponível." }, { status: 503 });
  const linhas = (Array.isArray(b.itens) ? b.itens : []).slice(0, 60) as Record<string, unknown>[];
  const itens: ItemOrc[] = [];
  const { data: servCompletos } = await db.from("com_servicos").select("id, aceita_desconto, tipo_preco, preco_centavos");
  const servPreco = new Map(((servCompletos ?? []) as { id: string; aceita_desconto: boolean; tipo_preco: string; preco_centavos: number | null }[]).map((s) => [s.id, s]));
  for (const l of linhas) {
    const id = texto(l.id, 40);
    if (!UUID.test(id)) continue;
    let qtd = Math.round(Number(l.qtd));
    if (!Number.isInteger(qtd) || qtd < 1) continue;
    if (l.tipo === "servico") {
      const s = cat.servicos.find((x) => x.id === id);
      if (!s) continue;
      qtd = Math.min(Math.max(qtd, s.qtd_min || 1), s.qtd_max ?? 99);
      const real = servPreco.get(id);
      const unit = real && real.tipo_preco !== "sob_orcamento" ? real.preco_centavos : null;
      itens.push({ chave: id, tipo: "servico", servico_id: id, pacote_id: null, nome: s.nome, descricao: s.descricao_curta || s.descricao,
        entregaveis: s.entregaveis, componentes: [], tipo_preco: s.tipo_preco, preco_unit_centavos: unit, preco_original_centavos: null,
        quantidade: qtd, desconto_centavos: 0, aceita_desconto: real?.aceita_desconto !== false });
    } else if (l.tipo === "pacote") {
      const p = cat.pacotes.find((x) => x.id === id);
      if (!p) continue;
      const { data: preco } = await db.from("com_pacotes").select("preco_centavos").eq("id", id).single();
      qtd = Math.min(qtd, 20);
      itens.push({ chave: id, tipo: "pacote", servico_id: null, pacote_id: id, nome: p.nome, descricao: p.descricao, entregaveis: p.beneficios,
        componentes: p.componentes.map((c) => ({ nome: c.nome, quantidade: c.qtd })), tipo_preco: p.tipo_preco,
        preco_unit_centavos: (preco as { preco_centavos: number } | null)?.preco_centavos ?? null,
        preco_original_centavos: p.preco_original, quantidade: qtd, desconto_centavos: 0, aceita_desconto: false });
    }
  }
  if (!itens.length) return NextResponse.json({ error: "Seu orçamento está vazio." }, { status: 400 });

  const t = calcularOrcamento(itens, { desconto_tipo: "valor", desconto_valor: 0, taxas: [], entrada_pct: cat.pagamento.entrada_pct, verba_midia_centavos: 0 });
  const utm = (b.utm && typeof b.utm === "object") ? Object.fromEntries(Object.entries(b.utm as Record<string, unknown>).slice(0, 8).map(([k, v]) => [texto(k, 30), texto(v, 120)])) : null;

  const { data: orc, error } = await db.from("com_orcamentos").insert({
    origem: "catalogo", status: "solicitacao", contato_nome: nome, contato_empresa: empresa || null, contato_whatsapp: whatsapp,
    contato_email: email || null, contato_cidade: cidade || null, observacoes: obs || null,
    data_desejada: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null, entrada_pct: cat.pagamento.entrada_pct,
    condicoes_pagamento: cat.pagamento.texto || null, condicoes: cat.condicoes,
    subtotal_centavos: t.subtotal, economia_centavos: t.economiaPacotes, total_centavos: t.total,
    tem_sob_orcamento: t.temSobOrcamento, tem_preco_variavel: t.temVariavel, utm,
  }).select("id, numero, token").single();
  if (error || !orc) {
    console.error("[catalogo/solicitar]", error);
    return NextResponse.json({ error: "Não foi possível registrar agora. Tente de novo ou chame no WhatsApp." }, { status: 500 });
  }
  const o = orc as { id: string; numero: string; token: string };
  const { error: e2 } = await db.from("com_orcamento_itens").insert(itens.map((it, k) => ({
    orcamento_id: o.id, tipo: it.tipo, servico_id: it.servico_id, pacote_id: it.pacote_id, nome: it.nome, descricao: it.descricao,
    entregaveis: it.entregaveis, componentes: it.componentes, tipo_preco: it.tipo_preco, preco_unit_centavos: it.preco_unit_centavos,
    preco_original_centavos: it.preco_original_centavos, quantidade: it.quantidade, desconto_centavos: 0, total_centavos: t.linhas[k].total, ordem: k + 1,
  })));
  if (e2) console.error("[catalogo/solicitar] itens", e2);

  await Promise.all([
    db.from("com_eventos").insert({ orcamento_id: o.id, tipo: "solicitacao", descricao: "Solicitação recebida pelo catálogo público", dados: { utm } }),
    db.from("com_acessos").insert({ tipo: "solicitacao", orcamento_id: o.id, ip_hash: ipHash, utm, sessao: texto(b.sessao, 60) || null }),
  ]);

  // aviso para a equipe (notificações do sistema)
  const { data: equipe } = await db.from("usuarios").select("id, papel, ativo").in("papel", ["admin", "equipe"]);
  const destinos = ((equipe ?? []) as { id: string; ativo: boolean | null }[]).filter((u) => u.ativo !== false);
  if (destinos.length) {
    const quem = empresa ? `${nome} (${empresa})` : nome;
    const r = await db.from("notificacoes").insert(destinos.map((u) => ({
      usuario_id: u.id, tipo: "comercial", titulo: `Nova solicitação ${o.numero}`,
      mensagem: `${quem} montou um orçamento de ${reais(t.total)}${t.temSobOrcamento ? " + itens a orçar" : ""} pelo catálogo.`,
      url: `/comercial/orcamentos/${o.id}`,
    })));
    if (r.error) { // banco ainda sem o tipo "comercial": manda como "info"
      await db.from("notificacoes").insert(destinos.map((u) => ({ usuario_id: u.id, tipo: "info", titulo: `Nova solicitação ${o.numero}`, mensagem: `${quem}: ${reais(t.total)}`, url: `/comercial/orcamentos/${o.id}` })));
    }
  }

  // mensagem organizada para o WhatsApp oficial
  const linhasMsg = itens.map((it, k) => {
    const v = it.preco_unit_centavos == null ? "sob orçamento" : `${it.tipo_preco === "a_partir" ? "a partir de " : ""}${reais(t.linhas[k].total)}`;
    return `• ${it.quantidade}× ${it.nome}${it.tipo === "pacote" ? " (pacote)" : ""} — ${v}`;
  });
  const msg = [
    `Olá, ${cat.empresa.nome}! Montei um orçamento pelo catálogo.`, "",
    `*Solicitação ${o.numero}*`,
    `Nome: ${nome}`, empresa ? `Empresa: ${empresa}` : "", cidade ? `Cidade: ${cidade}` : "", "",
    "*Itens*", ...linhasMsg, "",
    t.economiaPacotes > 0 ? `Economia com pacotes: ${reais(t.economiaPacotes)}` : "",
    `*${t.temSobOrcamento || t.temVariavel ? "Total estimado" : "Total"}: ${reais(t.total)}*${t.temSobOrcamento ? " + itens a orçar" : ""}`,
    `Entrada (${cat.pagamento.entrada_pct}%): ${reais(t.entrada)} · Na entrega: ${reais(t.restante)}`,
    data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? `Data desejada: ${dataBR(data)}` : "",
    obs ? `Observações: ${obs}` : "",
    "", "Valores estimados, sujeitos à confirmação da equipe.",
  ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "").join("\n");

  return NextResponse.json({
    ok: true, numero: o.numero, token: o.token,
    whatsapp: whatsDigitos(cat.empresa.whatsapp), mensagem: msg,
    totais: { total: t.total, entrada: t.entrada, restante: t.restante, economia: t.economiaPacotes, parcial: t.temSobOrcamento, estimado: t.temVariavel },
  });
}
