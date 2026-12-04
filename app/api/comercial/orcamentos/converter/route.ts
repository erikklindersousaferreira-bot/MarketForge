// app/api/comercial/orcamentos/converter/route.ts — Converte uma proposta APROVADA em trabalho:
//  1) cliente (usa o vinculado ou cadastra; prospecto vira ativo)
//  2) cobranças de entrada e saldo no Financeiro
//  3) tarefas do projeto (uma por item + kickoff)
// Sem duplicar: cada passo guarda o que criou em com_orcamentos.conversao e, se repetir, pula o que já existe.
// Usa a sessão do usuário (RLS): cobranças e cadastro de cliente são do administrador.
import { NextRequest, NextResponse } from "next/server";
import { exigirEquipe, erro, texto } from "@/lib/comercial-server";
import { carregarProposta } from "@/lib/proposta-server";
import { reais } from "@/lib/comercial";
import { dataBR } from "@/lib/orcamento";

type Conversao = {
  iniciado_em?: string; concluido_em?: string; por?: string;
  cliente_id?: string; cliente_novo?: boolean;
  cobrancas?: string[]; tarefas?: string[];
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const g = await exigirEquipe();
  if ("resposta" in g) return g.resposta;
  const { db, userId, papel } = g;
  if (papel !== "admin") return erro("Só o administrador pode converter propostas (cria cliente e cobranças).", 403);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return erro("Dados inválidos."); }
  const id = texto(b.id, 40);
  if (!UUID.test(id)) return erro("Orçamento inválido.");
  const gerarCobrancas = b.cobrancas !== false;
  const gerarTarefas = b.tarefas !== false;
  const vencEntrada = texto(b.vencEntrada, 10);
  const vencSaldo = texto(b.vencSaldo, 10);
  const responsavel = texto(b.responsavel, 40);
  const prazoTarefas = texto(b.prazoTarefas, 10);
  if (gerarCobrancas && (!DATA.test(vencEntrada) || !DATA.test(vencSaldo))) return erro("Informe os vencimentos da entrada e do saldo.");
  if (gerarCobrancas && vencSaldo < vencEntrada) return erro("O saldo não pode vencer antes da entrada.");
  if (responsavel && !UUID.test(responsavel)) return erro("Responsável inválido.");
  if (prazoTarefas && !DATA.test(prazoTarefas)) return erro("Prazo das tarefas inválido.");

  const { data: o0, error: e0 } = await db.from("com_orcamentos").select("*").eq("id", id).single();
  if (e0 || !o0) return erro("Orçamento não encontrado.", 404);
  const orc = o0 as Record<string, unknown> & { numero: string; status: string; token: string; cliente_id: string | null; conversao: Conversao | null };
  if (orc.status === "convertido") return NextResponse.json({ ok: true, jaConvertido: true, conversao: orc.conversao });
  if (orc.status !== "aprovado") return erro("Só propostas aprovadas podem ser convertidas.", 409);

  // trava contra clique duplo: outra conversão começou há menos de 1 minuto
  const conv: Conversao = { ...(orc.conversao ?? {}) };
  if (conv.iniciado_em && !conv.concluido_em && Date.now() - new Date(conv.iniciado_em).getTime() < 60_000) {
    return erro("A conversão já está em andamento. Aguarde alguns segundos.", 409);
  }
  conv.iniciado_em = new Date().toISOString();
  conv.por = userId;
  const salvarConv = async () => {
    const { error } = await db.from("com_orcamentos").update({ conversao: conv }).eq("id", id);
    if (error) throw new Error(error.message);
  };

  // valores da versão aprovada (a mesma que o cliente viu)
  const dados = await carregarProposta(db, orc.token ? { token: orc.token } : { id });
  if (!dados) return erro("Não foi possível ler a proposta.", 500);
  const { tot, itens } = dados;
  const o = dados.orc as Record<string, unknown>;
  const nomeCliente = String(o.contato_empresa || o.contato_nome || "Cliente");
  const criados: string[] = [];

  try {
    await salvarConv();

    /* 1) cliente */
    if (!conv.cliente_id) {
      if (orc.cliente_id) {
        conv.cliente_id = orc.cliente_id;
        const { data: c } = await db.from("clientes").select("status").eq("id", orc.cliente_id).maybeSingle();
        if ((c as { status?: string } | null)?.status === "prospecto") {
          await db.from("clientes").update({ status: "ativo" }).eq("id", orc.cliente_id);
          criados.push("Cliente passou de prospecto para ativo");
        }
      } else {
        const { data: c, error } = await db.from("clientes").insert({
          nome: nomeCliente, email: (o.contato_email as string) || null, telefone: (o.contato_whatsapp as string) || null, status: "ativo",
          observacoes: `Cliente da proposta ${orc.numero}${o.contato_nome && o.contato_empresa ? ` — contato: ${o.contato_nome}` : ""}`,
        }).select("id").single();
        if (error || !c) throw new Error(`Cliente: ${error?.message ?? "falha ao cadastrar"}`);
        conv.cliente_id = (c as { id: string }).id;
        conv.cliente_novo = true;
        await db.from("com_orcamentos").update({ cliente_id: conv.cliente_id }).eq("id", id);
        criados.push(`Cliente ${nomeCliente} cadastrado`);
      }
      await salvarConv();
    }

    /* 2) cobranças */
    if (gerarCobrancas && !conv.cobrancas) {
      const linhas: Record<string, unknown>[] = [];
      const pct = Number(o.entrada_pct ?? 50);
      if (tot.entrada > 0) linhas.push({ descricao: `Entrada ${pct}% — Proposta ${orc.numero}`, valor: tot.entrada / 100, vencimento: vencEntrada });
      if (tot.restante > 0) linhas.push({ descricao: `Saldo na entrega — Proposta ${orc.numero}`, valor: tot.restante / 100, vencimento: vencSaldo });
      const ids: string[] = [];
      for (const l of linhas) {
        const { data: c, error } = await db.from("cobrancas").insert({
          ...l, cliente_id: conv.cliente_id, competencia: String(l.vencimento).slice(0, 7), status: "pendente", tipo: "projeto", recorrente: false,
          observacoes: `Gerada da proposta ${orc.numero} (versão ${dados.versao}). Total ${reais(tot.total)}.`,
        }).select("id").single();
        if (error || !c) throw new Error(`Cobrança: ${error?.message ?? "falha ao criar"}`);
        ids.push((c as { id: string }).id);
      }
      conv.cobrancas = ids;
      await salvarConv();
      if (ids.length) criados.push(`${ids.length} cobrança(s) no Financeiro`);
    }

    /* 3) tarefas */
    if (gerarTarefas && !conv.tarefas) {
      const prazo = (d: string) => `${d}T18:00:00-03:00`;
      const hoje = new Date(Date.now() - 3 * 3600_000);
      const daqui = (n: number) => { const d = new Date(hoje); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
      const fim = prazoTarefas || (o.data_desejada as string) || daqui(15);
      const base = { cliente_id: conv.cliente_id, responsavel_id: responsavel || null, criado_por: userId, status: "pendente", pontos_penalidade: 0, penalidade_aplicada: false };
      const lista: Record<string, unknown>[] = [{
        ...base, titulo: `Kickoff — ${nomeCliente} (${orc.numero})`, prioridade: "alta", prazo: prazo(daqui(2)),
        descricao: [`Proposta ${orc.numero} aprovada: ${reais(tot.total)}.`, "Alinhar cronograma, materiais e acessos com o cliente.",
          tot.entrada > 0 ? `Confirmar pagamento da entrada (${reais(tot.entrada)}).` : "", o.prazo_texto ? `Prazo combinado: ${o.prazo_texto}` : ""].filter(Boolean).join("\n"),
      }];
      for (const i of itens) {
        const entreg = (i.entregaveis ?? []).map((e) => `• ${e}`);
        const comp = (i.componentes ?? []).map((c) => `• ${c.quantidade > 1 ? `${c.quantidade}× ` : ""}${c.nome}`);
        lista.push({
          ...base, titulo: `${i.quantidade > 1 ? `${i.quantidade}× ` : ""}${i.nome} — ${nomeCliente}`, prioridade: "media", prazo: prazo(fim),
          descricao: [`Proposta ${orc.numero}${i.tipo === "pacote" ? " · pacote" : ""}`, i.descricao ?? "", ...(comp.length ? ["", "Inclui:", ...comp] : []), ...(entreg.length ? ["", "Entregáveis:", ...entreg] : [])].filter((l, k, a) => l !== "" || a[k - 1] !== "").join("\n").trim(),
        });
      }
      const { data: ts, error } = await db.from("tarefas").insert(lista).select("id");
      if (error) throw new Error(`Tarefas: ${error.message}`);
      conv.tarefas = ((ts ?? []) as { id: string }[]).map((t) => t.id);
      await salvarConv();
      criados.push(`${conv.tarefas.length} tarefa(s)${fim ? ` com prazo até ${dataBR(fim)}` : ""}`);
    }

    /* 4) fecha */
    conv.concluido_em = new Date().toISOString();
    const { error: eF } = await db.from("com_orcamentos").update({ status: "convertido", convertido_em: conv.concluido_em, conversao: conv }).eq("id", id).eq("status", "aprovado");
    if (eF) throw new Error(eF.message);
    await db.from("com_eventos").insert({ orcamento_id: id, tipo: "convertido", descricao: `Convertido em projeto: ${criados.join(" · ") || "sem itens novos"}`, dados: conv, usuario_id: userId });
    return NextResponse.json({ ok: true, conversao: conv, criados });
  } catch (e) {
    // o que já foi criado fica guardado em conversao; tentar de novo continua de onde parou
    conv.iniciado_em = undefined;
    await db.from("com_orcamentos").update({ conversao: conv }).eq("id", id);
    console.error("[converter]", e);
    return erro(`${e instanceof Error ? e.message : "Erro inesperado"}. O que já foi criado não será duplicado; tente de novo.`, 500);
  }
}
