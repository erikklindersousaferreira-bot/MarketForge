"use client";

// components/comercial/EditorOrcamento.tsx — Gerador interno de orçamentos (criar, editar, enviar, aprovar)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  type Categoria, type ConfigEmpresa, type ConfigPagamento, type ConfigTaxas, type Pacote, type PacoteItem, type Servico,
  paraCampo, paraCentavos, reais,
} from "@/lib/comercial";
import {
  type ItemOrc, type StatusOrc, type Taxa, STATUS_ENVIADOS, STATUS_PUBLICOS, STATUS_TRAVADOS,
  calcularOrcamento, dataBR, hojeMais, novaChave, whatsDigitos,
} from "@/lib/orcamento";
import { CampoDinheiro, Icone, useToast } from "./ui";
import { SeletorItens } from "./SeletorItens";
import { SeloStatus } from "./SeloStatus";

type Cliente = { id: string; nome: string; email: string | null; telefone: string | null };
type Evento = { id: string; tipo: string; descricao: string | null; criado_em: string; usuario?: { nome: string } | null };
type Membro = { id: string; nome: string };
type Conversao = { cliente_id?: string; cliente_novo?: boolean; cobrancas?: string[]; tarefas?: string[]; concluido_em?: string };
type FormConv = { cobrancas: boolean; vencEntrada: string; vencSaldo: string; tarefas: boolean; responsavel: string; prazo: string };

type Dados = {
  id: string | null; numero: string; status: StatusOrc; origem: string; token: string;
  cliente_id: string; contato_nome: string; contato_empresa: string; contato_whatsapp: string; contato_email: string; contato_cidade: string;
  titulo: string; apresentacao: string; observacoes: string; observacoes_internas: string;
  data_desejada: string; validade: string; prazo_texto: string; condicoes_pagamento: string; entrada_pct: number; condicoes: string[];
  desconto_tipo: "valor" | "percentual"; desconto_campo: string; taxas: (Taxa & { campo: string; chave: string })[]; verba_campo: string;
  versao_atual: number; link_revogado: boolean;
};

const VAZIO: Dados = {
  id: null, numero: "", status: "rascunho", origem: "interno", token: "",
  cliente_id: "", contato_nome: "", contato_empresa: "", contato_whatsapp: "", contato_email: "", contato_cidade: "Marabá",
  titulo: "", apresentacao: "", observacoes: "", observacoes_internas: "",
  data_desejada: "", validade: "", prazo_texto: "", condicoes_pagamento: "", entrada_pct: 50, condicoes: [],
  desconto_tipo: "valor", desconto_campo: "", taxas: [], verba_campo: "", versao_atual: 0, link_revogado: false,
};

export function EditorOrcamento({ id }: { id: string | null }) {
  const router = useRouter();
  const { mostrar, Toast } = useToast();
  const [d, setD] = useState<Dados>(VAZIO);
  const [itens, setItens] = useState<ItemOrc[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [empresa, setEmpresa] = useState<Partial<ConfigEmpresa>>({});
  const [taxasCfg, setTaxasCfg] = useState<Partial<ConfigTaxas>>({});
  const [modoCliente, setModoCliente] = useState<"existente" | "novo">("existente");
  const [criarCliente, setCriarCliente] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [seletor, setSeletor] = useState(false);
  const [aprovacao, setAprovacao] = useState<{ nome: string; doc: string; ok: boolean } | null>(null);
  const [descAberta, setDescAberta] = useState<Record<string, boolean>>({});
  const [conversao, setConversao] = useState<Conversao | null>(null);
  const [equipe, setEquipe] = useState<Membro[]>([]);
  const [formConv, setFormConv] = useState<FormConv | null>(null);
  const [convertendo, setConvertendo] = useState(false);
  const [erroConv, setErroConv] = useState("");

  const carregar = useCallback(async () => {
    const [cat, serv, pac, pit, cli, cfg] = await Promise.all([
      supabase.from("com_categorias").select("*").order("ordem"),
      supabase.from("com_servicos").select("*").order("ordem"),
      supabase.from("com_pacotes").select("*").order("ordem"),
      supabase.from("com_pacote_itens").select("*").order("ordem"),
      supabase.from("clientes").select("id, nome, email, telefone").order("nome"),
      supabase.from("com_config").select("chave, valor"),
    ]);
    const eq = await supabase.from("usuarios").select("id, nome, papel, ativo").in("papel", ["admin", "equipe"]).order("nome");
    setEquipe(((eq.data ?? []) as (Membro & { ativo: boolean | null })[]).filter((u) => u.ativo !== false).map(({ id, nome }) => ({ id, nome })));
    const e0 = cat.error || serv.error || cfg.error;
    if (e0) { setErro(e0.message.includes("does not exist") ? "Rode os arquivos etapa21 e etapa22 no Supabase." : e0.message); setCarregando(false); return; }
    const pis = (pit.data ?? []) as PacoteItem[];
    setCategorias((cat.data ?? []) as Categoria[]);
    setServicos((serv.data ?? []) as Servico[]);
    setPacotes(((pac.data ?? []) as Pacote[]).map((p) => ({ ...p, itens: pis.filter((i) => i.pacote_id === p.id) })));
    setClientes((cli.data ?? []) as Cliente[]);
    const m = new Map(((cfg.data ?? []) as { chave: string; valor: unknown }[]).map((r) => [r.chave, r.valor]));
    const pg = (m.get("pagamento") ?? {}) as Partial<ConfigPagamento>;
    setEmpresa((m.get("empresa") ?? {}) as Partial<ConfigEmpresa>);
    setTaxasCfg((m.get("taxas") ?? {}) as Partial<ConfigTaxas>);

    if (!id) {
      setD({
        ...VAZIO, entrada_pct: pg.entrada_pct ?? 50, condicoes_pagamento: pg.texto ?? "", validade: hojeMais(pg.validade_dias ?? 15),
        condicoes: ((m.get("condicoes") as string[] | undefined) ?? []).slice(),
        apresentacao: "Preparamos esta proposta com as soluções que conversamos. Abaixo estão o escopo, os valores e as condições para começarmos.",
      });
      setItens([]); setEventos([]); setModoCliente("existente");
      setCarregando(false); return;
    }

    const [o, it, ev] = await Promise.all([
      supabase.from("com_orcamentos").select("*").eq("id", id).single(),
      supabase.from("com_orcamento_itens").select("*").eq("orcamento_id", id).order("ordem"),
      supabase.from("com_eventos").select("id, tipo, descricao, criado_em, usuario:usuario_id(nome)").eq("orcamento_id", id).order("criado_em", { ascending: false }),
    ]);
    if (o.error || !o.data) { setErro("Orçamento não encontrado."); setCarregando(false); return; }
    const r = o.data as Record<string, unknown>;
    const s = (v: unknown) => (v == null ? "" : String(v));
    setD({
      id: s(r.id), numero: s(r.numero), status: r.status as StatusOrc, origem: s(r.origem), token: s(r.token),
      cliente_id: s(r.cliente_id), contato_nome: s(r.contato_nome), contato_empresa: s(r.contato_empresa), contato_whatsapp: s(r.contato_whatsapp),
      contato_email: s(r.contato_email), contato_cidade: s(r.contato_cidade), titulo: s(r.titulo), apresentacao: s(r.apresentacao),
      observacoes: s(r.observacoes), observacoes_internas: s(r.observacoes_internas), data_desejada: s(r.data_desejada), validade: s(r.validade),
      prazo_texto: s(r.prazo_texto), condicoes_pagamento: s(r.condicoes_pagamento), entrada_pct: Number(r.entrada_pct ?? 50),
      condicoes: (r.condicoes as string[]) ?? [], desconto_tipo: r.desconto_tipo === "percentual" ? "percentual" : "valor",
      desconto_campo: r.desconto_tipo === "percentual" ? String(Number(r.desconto_valor) || "") : (Number(r.desconto_valor) ? paraCampo(Number(r.desconto_valor)) : ""),
      taxas: ((r.taxas as Taxa[]) ?? []).map((t) => ({ ...t, chave: novaChave(), campo: t.tipo === "percentual" ? String(t.valor) : paraCampo(t.valor) })),
      verba_campo: Number(r.verba_midia_centavos) ? paraCampo(Number(r.verba_midia_centavos)) : "", versao_atual: Number(r.versao_atual ?? 0),
      link_revogado: r.link_revogado === true,
    });
    setConversao((r.conversao as Conversao | null) ?? null);
    setModoCliente(r.cliente_id ? "existente" : "novo");
    setCriarCliente(!r.cliente_id);
    const servMap = new Map(((serv.data ?? []) as Servico[]).map((x) => [x.id, x]));
    setItens(((it.data ?? []) as Record<string, unknown>[]).map((x) => ({
      chave: novaChave(), tipo: x.tipo as ItemOrc["tipo"], servico_id: (x.servico_id as string) ?? null, pacote_id: (x.pacote_id as string) ?? null,
      nome: String(x.nome), descricao: (x.descricao as string) ?? null, entregaveis: (x.entregaveis as string[]) ?? [],
      componentes: (x.componentes as ItemOrc["componentes"]) ?? [], tipo_preco: x.tipo_preco as ItemOrc["tipo_preco"],
      preco_unit_centavos: x.preco_unit_centavos == null ? null : Number(x.preco_unit_centavos),
      preco_original_centavos: x.preco_original_centavos == null ? null : Number(x.preco_original_centavos),
      quantidade: Number(x.quantidade), desconto_centavos: Number(x.desconto_centavos ?? 0),
      aceita_desconto: x.tipo === "pacote" ? false : x.servico_id ? servMap.get(String(x.servico_id))?.aceita_desconto !== false : true,
    })));
    setEventos((ev.data ?? []) as unknown as Evento[]);
    setSujo(false);
    setCarregando(false);
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!sujo) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [sujo]);

  const travado = STATUS_TRAVADOS.includes(d.status);
  const ajustes = useMemo(() => ({
    desconto_tipo: d.desconto_tipo,
    desconto_valor: d.desconto_tipo === "percentual" ? Number(d.desconto_campo.replace(",", ".")) || 0 : paraCentavos(d.desconto_campo) ?? 0,
    taxas: d.taxas.map((t) => ({ descricao: t.descricao, tipo: t.tipo, valor: t.tipo === "percentual" ? Number(t.campo.replace(",", ".")) || 0 : paraCentavos(t.campo) ?? 0 })),
    entrada_pct: d.entrada_pct,
    verba_midia_centavos: paraCentavos(d.verba_campo) ?? 0,
  }), [d.desconto_tipo, d.desconto_campo, d.taxas, d.entrada_pct, d.verba_campo]);
  const tot = useMemo(() => calcularOrcamento(itens, ajustes), [itens, ajustes]);

  const set = <K extends keyof Dados>(k: K, v: Dados[K]) => { setD((x) => ({ ...x, [k]: v })); setSujo(true); };
  const setItem = (chave: string, dados: Partial<ItemOrc>) => { setItens((l) => l.map((i) => (i.chave === chave ? { ...i, ...dados } : i))); setSujo(true); };

  function adicionar(i: ItemOrc) {
    setItens((l) => {
      // mesmo serviço/pacote do catálogo: soma a quantidade
      const igual = l.find((x) => (i.servico_id && x.servico_id === i.servico_id) || (i.pacote_id && x.pacote_id === i.pacote_id));
      if (igual) return l.map((x) => (x === igual ? { ...x, quantidade: x.quantidade + i.quantidade } : x));
      return [...l, i];
    });
    // condições específicas do item entram nas condições da proposta (sem repetir)
    if (i.condicoes?.length) setD((x) => ({ ...x, condicoes: [...x.condicoes, ...i.condicoes!.filter((c) => !x.condicoes.includes(c))] }));
    setSujo(true);
    mostrar(`${i.nome} adicionado.`);
  }

  function escolherCliente(cid: string) {
    const c = clientes.find((x) => x.id === cid);
    setD((x) => ({
      ...x, cliente_id: cid,
      contato_empresa: c?.nome ?? x.contato_empresa,
      contato_email: x.contato_email || c?.email || "",
      contato_whatsapp: x.contato_whatsapp || c?.telefone || "",
    }));
    setSujo(true);
  }

  async function salvar(silencioso = false): Promise<string | null> {
    if (travado) return d.id;
    if (!d.contato_nome.trim() && !d.contato_empresa.trim() && !d.cliente_id) { mostrar("Informe o cliente ou o contato.", true); return null; }
    if (d.entrada_pct < 0 || d.entrada_pct > 100) { mostrar("Entrada entre 0% e 100%.", true); return null; }
    setSalvando(true);
    const resp = await fetch("/api/comercial/orcamentos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        criarCliente: modoCliente === "novo" && criarCliente && !d.cliente_id,
        orcamento: {
          id: d.id, cliente_id: modoCliente === "existente" ? d.cliente_id : d.cliente_id || "",
          contato_nome: d.contato_nome, contato_empresa: d.contato_empresa, contato_whatsapp: d.contato_whatsapp, contato_email: d.contato_email,
          contato_cidade: d.contato_cidade, titulo: d.titulo, apresentacao: d.apresentacao, observacoes: d.observacoes, observacoes_internas: d.observacoes_internas,
          data_desejada: d.data_desejada, validade: d.validade, prazo_texto: d.prazo_texto, condicoes_pagamento: d.condicoes_pagamento,
          entrada_pct: d.entrada_pct, condicoes: d.condicoes, desconto_tipo: ajustes.desconto_tipo, desconto_valor: ajustes.desconto_valor,
          taxas: ajustes.taxas, verba_midia_centavos: ajustes.verba_midia_centavos,
        },
        itens,
      }),
    });
    const j = await resp.json().catch(() => ({}));
    setSalvando(false);
    if (!resp.ok) { mostrar(j.error ?? "Não foi possível salvar.", true); return null; }
    setSujo(false);
    if (!silencioso) mostrar("Orçamento salvo.");
    const nid = j.orcamento?.id as string;
    if (!d.id) { router.replace(`/comercial/orcamentos/${nid}`); return nid; }
    await carregar();
    return nid;
  }

  async function acao(nome: string, extra: Record<string, string> = {}) {
    let oid = d.id;
    if (sujo || !oid) { oid = await salvar(true); if (!oid) return false; }
    const r = await fetch("/api/comercial/orcamentos/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: oid, acao: nome, ...extra }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { mostrar(j.error ?? "Não foi possível concluir.", true); return false; }
    if (nome === "duplicar" && j.novoId) { mostrar("Cópia criada."); router.push(`/comercial/orcamentos/${j.novoId}`); return true; }
    await carregar();
    return true;
  }

  async function excluir() {
    if (!d.id) { router.push("/comercial/orcamentos"); return; }
    const extra = d.status === "convertido" ? "\n\nO cliente, as cobranças e as tarefas criados na conversão continuam no sistema." : "";
    if (!confirm(`Excluir o orçamento ${d.numero}?\n\nO histórico, as versões e o link do cliente também são apagados. Não dá para desfazer.${extra}`)) return;
    const r = await fetch("/api/comercial/orcamentos/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id, acao: "excluir" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { mostrar(j.error ?? "Não foi possível excluir.", true); return; }
    setSujo(false);
    router.push("/comercial/orcamentos");
  }

  async function abrirPdf(baixar: boolean) {
    // abre a aba já (evita bloqueio de pop-up) e carrega o PDF depois de salvar
    const aba = window.open("about:blank", "_blank");
    let oid = d.id;
    if (sujo || !oid) oid = await salvar(true);
    if (!oid) { aba?.close(); return; }
    const url = `/api/proposta/pdf?id=${oid}${baixar ? "&baixar=1" : ""}`;
    if (aba) aba.location.href = url; else window.location.href = url;
  }

  const linkCliente = d.token && typeof window !== "undefined" ? `${window.location.origin}/proposta/${d.token}` : "";
  const linkAtivo = d.versao_atual > 0 && !d.link_revogado && STATUS_PUBLICOS.includes(d.status);

  async function copiarLink() {
    try { await navigator.clipboard.writeText(linkCliente); mostrar("Link copiado."); }
    catch { prompt("Copie o link:", linkCliente); }
  }

  function mensagemWhats(): string {
    const nome = d.contato_nome.split(" ")[0] || "";
    const linhas = itens.map((i, k) => `• ${i.quantidade}× ${i.nome} — ${i.preco_unit_centavos == null ? "a definir" : reais(tot.linhas[k].total)}`);
    return [
      `Olá${nome ? `, ${nome}` : ""}! Segue a proposta ${d.numero || ""} da ${empresa.nome || "MarketForge"}:`, "",
      ...linhas, "",
      tot.descontoGeral + tot.descontoItens > 0 ? `Descontos: − ${reais(tot.descontoGeral + tot.descontoItens)}` : "",
      tot.totalTaxas > 0 ? `Taxas: ${reais(tot.totalTaxas)}` : "",
      `*Investimento: ${reais(tot.total)}*`,
      `Entrada (${d.entrada_pct}%): ${reais(tot.entrada)} · Na entrega: ${reais(tot.restante)}`,
      tot.verbaMidia ? `Verba de anúncios (paga direto à plataforma): ${reais(tot.verbaMidia)}` : "",
      d.validade ? `Válida até ${dataBR(d.validade)}.` : "", "",
      linkCliente && !d.link_revogado ? `Veja a proposta completa e aprove online:\n${linkCliente}` : "",
    ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "").join("\n");
  }

  async function enviarWhats() {
    const num = whatsDigitos(d.contato_whatsapp);
    if (!num) { mostrar("Informe o WhatsApp do cliente.", true); return; }
    if (d.link_revogado) { mostrar("O link do cliente está desativado. Reative ou gere um novo antes de enviar.", true); return; }
    // proposta nova ou alterada: gera a versão (e o link passa a mostrar ela) antes de abrir o WhatsApp
    const precisaVersao = sujo || !d.id || !STATUS_ENVIADOS.includes(d.status);
    if (precisaVersao && !confirm(`Enviar a proposta pelo WhatsApp?\n\nIsso gera a versão ${d.versao_atual + 1} e o link para o cliente aprovar online.`)) return;
    const aba = window.open("about:blank", "_blank");
    if (precisaVersao && !(await acao("enviar", { motivo: "whatsapp" }))) { aba?.close(); return; }
    const url = `https://wa.me/${num}?text=${encodeURIComponent(mensagemWhats())}`;
    if (aba) aba.location.href = url; else window.location.href = url;
    if (precisaVersao) mostrar("Proposta enviada. O cliente já pode abrir o link.");
  }

  function abrirConversao() {
    setErroConv("");
    setFormConv({
      cobrancas: true, vencEntrada: hojeMais(0), vencSaldo: d.data_desejada && d.data_desejada > hojeMais(0) ? d.data_desejada : hojeMais(30),
      tarefas: true, responsavel: "", prazo: d.data_desejada && d.data_desejada > hojeMais(0) ? d.data_desejada : hojeMais(15),
    });
  }

  async function converter() {
    if (!formConv || !d.id) return;
    setConvertendo(true); setErroConv("");
    const r = await fetch("/api/comercial/orcamentos/converter", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id, cobrancas: formConv.cobrancas, vencEntrada: formConv.vencEntrada, vencSaldo: formConv.vencSaldo,
        tarefas: formConv.tarefas, responsavel: formConv.responsavel, prazoTarefas: formConv.prazo }),
    });
    const j = await r.json().catch(() => ({}));
    setConvertendo(false);
    if (!r.ok) { setErroConv(j.error ?? "Não foi possível converter."); return; }
    setFormConv(null);
    mostrar(j.jaConvertido ? "Esta proposta já tinha sido convertida." : "Proposta convertida em projeto.");
    await carregar();
  }

  if (carregando) return <div className="com-carregando"><div /><div /><div /><div /></div>;
  if (erro) return <div className="com-aviso verm"><Icone nome="alerta" /><div>{erro}</div></div>;

  const descontoInfo = d.desconto_tipo === "percentual" ? `${ajustes.desconto_valor}% sobre ${reais(tot.baseDescontoGeral)}` : `sobre ${reais(tot.baseDescontoGeral)}`;

  return (
    <div>
      <Link href="/comercial/orcamentos" className="com-voltar"><Icone nome="cima" style={{ transform: "rotate(-90deg)" }} />Orçamentos</Link>
      <div className="com-editor-topo">
        <h2>{d.numero || "Novo orçamento"} {d.id && <SeloStatus s={d.status} validade={d.validade} />}{d.versao_atual > 0 && <span className="com-tag">Versão {d.versao_atual}</span>}{d.origem === "catalogo" && <span className="com-tag lj">Veio do catálogo</span>}</h2>
        {sujo && !travado && <span className="com-pendente"><Icone nome="alerta" />Alterações não salvas</span>}
      </div>

      {travado && (
        <div className="com-aviso info">
          <Icone nome="info" />
          <div style={{ flex: 1 }}>Este orçamento está <b>{d.status === "aprovado" ? "aprovado" : d.status === "convertido" ? "convertido" : d.status}</b> e não pode ser editado. Para mudar algo, reabra para revisão: a próxima vez que enviar, sai uma nova versão.</div>
          {d.status !== "convertido" && <button className="com-btn borda mini" onClick={() => acao("revisar")}>Revisar orçamento</button>}
        </div>
      )}
      {d.status === "aguardando_envio" && d.versao_atual > 0 && (
        <div className="com-aviso"><Icone nome="alerta" /><div>A proposta foi alterada depois do envio. Envie de novo para gerar a <b>versão {d.versao_atual + 1}</b> e pedir uma nova aprovação.</div></div>
      )}

      <div className="com-editor">
        <div className="com-col">
          {/* Cliente */}
          <fieldset disabled={travado} className="com-secao" style={{ border: "1px solid var(--com-linha)", margin: 0 }}>
            <h3><Icone nome="predio" />Cliente</h3>
            <div className="com-segmento">
              <button type="button" className={modoCliente === "existente" ? "on" : ""} onClick={() => setModoCliente("existente")}>Cliente cadastrado</button>
              <button type="button" className={modoCliente === "novo" ? "on" : ""} onClick={() => { setModoCliente("novo"); set("cliente_id", ""); }}>Novo contato</button>
            </div>
            {modoCliente === "existente" && (
              <div className="com-campo"><label>Cliente</label>
                <select value={d.cliente_id} onChange={(e) => escolherCliente(e.target.value)}>
                  <option value="">Escolha um cliente...</option>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            )}
            <div className="com-campos">
              <div className="com-campo"><label>Nome do contato</label><input value={d.contato_nome} onChange={(e) => set("contato_nome", e.target.value)} /></div>
              <div className="com-campo"><label>Empresa</label><input value={d.contato_empresa} onChange={(e) => set("contato_empresa", e.target.value)} /></div>
              <div className="com-campo"><label>WhatsApp</label><input inputMode="tel" value={d.contato_whatsapp} onChange={(e) => set("contato_whatsapp", e.target.value)} placeholder="(94) 9 9999-9999" /></div>
              <div className="com-campo"><label>E-mail <span className="dica">(opcional)</span></label><input type="email" value={d.contato_email} onChange={(e) => set("contato_email", e.target.value)} /></div>
              <div className="com-campo"><label>Cidade</label><input value={d.contato_cidade} onChange={(e) => set("contato_cidade", e.target.value)} /></div>
              <div className="com-campo"><label>Título da proposta <span className="dica">(opcional)</span></label><input value={d.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder="Ex.: Campanha de inauguração" /></div>
            </div>
            {modoCliente === "novo" && !d.cliente_id && (
              <label style={{ display: "flex", gap: ".55rem", alignItems: "center", fontSize: ".84rem", fontWeight: 600 }}>
                <input type="checkbox" checked={criarCliente} onChange={(e) => setCriarCliente(e.target.checked)} />
                Cadastrar também em Clientes (como prospecto) ao salvar
              </label>
            )}
          </fieldset>

          {/* Itens */}
          <div className="com-secao">
            <h3><Icone nome="sacola" />Serviços e pacotes</h3>
            {itens.length === 0 && <div className="com-vazio" style={{ padding: "1.25rem" }}><Icone nome="pacote" /><b>Nenhum item ainda</b>Adicione serviços, pacotes ou um item personalizado.</div>}
            {itens.map((i, k) => {
              const linha = tot.linhas[k];
              const s = i.servico_id ? servicos.find((x) => x.id === i.servico_id) : null;
              return (
                <div key={i.chave} className={`com-item${i.tipo === "pacote" ? " pacote" : ""}`}>
                  <div className="com-item-cab">
                    <span className="com-tile"><Icone nome={i.tipo === "pacote" ? "pacote" : s?.icone ?? "estrela"} /></span>
                    <div style={{ minWidth: 0 }}>
                      <input className="com-item-nome" value={i.nome} disabled={travado} onChange={(e) => setItem(i.chave, { nome: e.target.value })} aria-label="Nome do item" />
                      <div className="com-tags" style={{ marginTop: ".3rem" }}>
                        <span className="com-tag">{i.tipo === "pacote" ? "Pacote" : i.tipo === "servico" ? "Serviço" : "Personalizado"}</span>
                        {i.tipo_preco === "a_partir" && <span className="com-tag amar">Valor estimado</span>}
                        {i.preco_unit_centavos == null && <span className="com-tag verm">Definir valor</span>}
                        {s && s.preco_centavos != null && i.preco_unit_centavos != null && i.preco_unit_centavos !== s.preco_centavos && <span className="com-tag lj">Preço ajustado (tabela {reais(s.preco_centavos)})</span>}
                      </div>
                    </div>
                    {!travado && (
                      <div style={{ display: "flex" }}>
                        <button className="com-icone-btn" title="Descrição" onClick={() => setDescAberta((x) => ({ ...x, [i.chave]: !x[i.chave] }))}><Icone nome="editar" /></button>
                        <button className="com-icone-btn" title="Subir" disabled={k === 0} onClick={() => { setItens((l) => { const n = [...l]; [n[k - 1], n[k]] = [n[k], n[k - 1]]; return n; }); setSujo(true); }}><Icone nome="cima" /></button>
                        <button className="com-icone-btn perigo" title="Remover" onClick={() => { setItens((l) => l.filter((x) => x.chave !== i.chave)); setSujo(true); }}><Icone nome="lixeira" /></button>
                      </div>
                    )}
                  </div>
                  {i.componentes.length > 0 && (
                    <div className="com-item-comp">{i.componentes.map((c, n) => <span key={n}><b>{c.quantidade}×</b> {c.nome}</span>)}</div>
                  )}
                  {(descAberta[i.chave] || (!travado && !i.descricao && i.tipo === "personalizado")) ? (
                    <textarea className="com-item-desc" value={i.descricao ?? ""} disabled={travado} onChange={(e) => setItem(i.chave, { descricao: e.target.value })} placeholder="Descrição que vai aparecer na proposta deste cliente" />
                  ) : i.descricao ? <div style={{ fontSize: ".82rem", color: "#71717a" }}>{i.descricao}</div> : null}
                  <div className="com-item-valores">
                    <div>
                      <label>Qtd.</label>
                      <div className="com-qtd">
                        <button type="button" disabled={travado} onClick={() => setItem(i.chave, { quantidade: Math.max(1, i.quantidade - 1) })} aria-label="Diminuir">−</button>
                        <input inputMode="numeric" value={i.quantidade} disabled={travado} onChange={(e) => setItem(i.chave, { quantidade: Math.max(1, Math.min(9999, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
                        <button type="button" disabled={travado} onClick={() => setItem(i.chave, { quantidade: Math.min(9999, i.quantidade + 1) })} aria-label="Aumentar">+</button>
                      </div>
                    </div>
                    <div>
                      <label>Valor unitário</label>
                      <CampoDinheiro valor={i.preco_unit_centavos == null ? "" : paraCampo(i.preco_unit_centavos)} disabled={travado} placeholder="A definir"
                        onChange={(v) => setItem(i.chave, { preco_unit_centavos: v.trim() ? paraCentavos(v) : null })} />
                    </div>
                    <div>
                      <label>Desconto no item</label>
                      <CampoDinheiro valor={i.desconto_centavos ? paraCampo(i.desconto_centavos) : ""} disabled={travado || i.tipo === "pacote"} placeholder={i.tipo === "pacote" ? "Já promocional" : "0,00"}
                        onChange={(v) => setItem(i.chave, { desconto_centavos: paraCentavos(v) ?? 0 })} />
                    </div>
                    <div className="com-item-total">
                      {linha.bruto !== linha.total && <s>{reais(linha.bruto)}</s>}
                      <b>{i.preco_unit_centavos == null ? "A definir" : reais(linha.total)}</b>
                      {i.tipo === "pacote" && i.preco_original_centavos ? <span style={{ fontSize: ".72rem", color: "#15803d", fontWeight: 700 }}>economia {reais((i.preco_original_centavos - (i.preco_unit_centavos ?? 0)) * i.quantidade)}</span> : null}
                    </div>
                  </div>
                </div>
              );
            })}
            {!travado && (
              <div className="com-add-itens">
                <button className="com-btn preto" onClick={() => setSeletor(true)}><Icone nome="mais" />Adicionar serviço ou pacote</button>
              </div>
            )}
          </div>

          {/* Ajustes */}
          <fieldset disabled={travado} className="com-secao" style={{ border: "1px solid var(--com-linha)", margin: 0 }}>
            <h3><Icone nome="etiqueta" />Descontos, taxas e anúncios</h3>
            <div className="com-campos">
              <div className="com-campo"><label>Desconto geral</label>
                <div style={{ display: "flex", gap: ".4rem" }}>
                  <div className="com-segmento" style={{ flexShrink: 0 }}>
                    <button type="button" className={d.desconto_tipo === "valor" ? "on" : ""} onClick={() => { set("desconto_tipo", "valor"); set("desconto_campo", ""); }}>R$</button>
                    <button type="button" className={d.desconto_tipo === "percentual" ? "on" : ""} onClick={() => { set("desconto_tipo", "percentual"); set("desconto_campo", ""); }}>%</button>
                  </div>
                  {d.desconto_tipo === "valor"
                    ? <CampoDinheiro valor={d.desconto_campo} onChange={(v) => set("desconto_campo", v)} />
                    : <input inputMode="decimal" value={d.desconto_campo} onChange={(e) => set("desconto_campo", e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="0" />}
                </div>
                <span className="dica">Vale só para serviços avulsos sem desconto próprio ({descontoInfo}). Pacotes já são promocionais.</span>
              </div>
              <div className="com-campo"><label>Investimento em anúncios <span className="dica">(fora do total)</span></label>
                <CampoDinheiro valor={d.verba_campo} onChange={(v) => set("verba_campo", v)} />
                <span className="dica">Pago pelo cliente direto à plataforma. Aparece separado na proposta.</span>
              </div>
            </div>
            <div className="com-campo"><label>Taxas</label>
              <div style={{ display: "grid", gap: ".45rem" }}>
                {d.taxas.map((t) => (
                  <div key={t.chave} className="com-taxa">
                    <input value={t.descricao} onChange={(e) => set("taxas", d.taxas.map((x) => (x.chave === t.chave ? { ...x, descricao: e.target.value } : x)))} placeholder="Descrição" />
                    <select className="tipo" value={t.tipo} onChange={(e) => set("taxas", d.taxas.map((x) => (x.chave === t.chave ? { ...x, tipo: e.target.value as Taxa["tipo"], campo: "" } : x)))}>
                      <option value="valor">Valor (R$)</option><option value="percentual">Percentual (%)</option>
                    </select>
                    <input inputMode="decimal" value={t.campo} onChange={(e) => set("taxas", d.taxas.map((x) => (x.chave === t.chave ? { ...x, campo: e.target.value.replace(/[^0-9.,]/g, "") } : x)))} placeholder={t.tipo === "percentual" ? "%" : "R$"} />
                    <button type="button" className="com-icone-btn perigo" onClick={() => set("taxas", d.taxas.filter((x) => x.chave !== t.chave))} title="Remover"><Icone nome="lixeira" /></button>
                  </div>
                ))}
                {!travado && <div className="com-add-itens">
                  <button type="button" className="com-btn borda mini" onClick={() => set("taxas", [...d.taxas, { chave: novaChave(), descricao: "Deslocamento", tipo: "valor", valor: 0, campo: "" }])}><Icone nome="mapa" />Deslocamento</button>
                  <button type="button" className="com-btn borda mini" onClick={() => set("taxas", [...d.taxas, { chave: novaChave(), descricao: "Entrega urgente", tipo: "percentual", valor: taxasCfg.urgencia_pct ?? 30, campo: String(taxasCfg.urgencia_pct ?? 30) }])}><Icone nome="raio" />Urgência ({taxasCfg.urgencia_pct ?? 30}%)</button>
                  <button type="button" className="com-btn borda mini" onClick={() => set("taxas", [...d.taxas, { chave: novaChave(), descricao: "Alteração adicional", tipo: "valor", valor: taxasCfg.alteracao_extra_centavos ?? 3000, campo: paraCampo(taxasCfg.alteracao_extra_centavos ?? 3000) }])}><Icone nome="restaurar" />Alteração extra</button>
                  <button type="button" className="com-btn borda mini" onClick={() => set("taxas", [...d.taxas, { chave: novaChave(), descricao: "", tipo: "valor", valor: 0, campo: "" }])}><Icone nome="mais" />Outra taxa</button>
                </div>}
              </div>
            </div>
          </fieldset>

          {/* Condições */}
          <fieldset disabled={travado} className="com-secao" style={{ border: "1px solid var(--com-linha)", margin: 0 }}>
            <h3><Icone nome="documento" />Condições e apresentação</h3>
            <div className="com-campos tres">
              <div className="com-campo"><label>Entrada (%)</label><input inputMode="numeric" value={String(d.entrada_pct)} onChange={(e) => set("entrada_pct", Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0))} /></div>
              <div className="com-campo"><label>Validade</label><input type="date" value={d.validade} onChange={(e) => set("validade", e.target.value)} /></div>
              <div className="com-campo"><label>Data desejada <span className="dica">(opcional)</span></label><input type="date" value={d.data_desejada} onChange={(e) => set("data_desejada", e.target.value)} /></div>
            </div>
            <div className="com-campos">
              <div className="com-campo"><label>Condição de pagamento</label><input value={d.condicoes_pagamento} onChange={(e) => set("condicoes_pagamento", e.target.value)} /></div>
              <div className="com-campo"><label>Prazo de entrega</label><input value={d.prazo_texto} onChange={(e) => set("prazo_texto", e.target.value)} placeholder="Ex.: 5 dias úteis após a gravação" /></div>
              <div className="com-campo cheio"><label>Texto de apresentação</label><textarea value={d.apresentacao} onChange={(e) => set("apresentacao", e.target.value)} /></div>
              <div className="com-campo"><label>Observações para o cliente</label><textarea value={d.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></div>
              <div className="com-campo"><label>Observações internas <span className="dica">(não vão para o cliente)</span></label><textarea value={d.observacoes_internas} onChange={(e) => set("observacoes_internas", e.target.value)} /></div>
            </div>
            <div className="com-campo"><label>Condições comerciais desta proposta</label>
              <div className="com-editavel">
                {d.condicoes.map((c, n) => (
                  <div key={n} className="com-editavel-linha">
                    <input value={c} onChange={(e) => set("condicoes", d.condicoes.map((x, k) => (k === n ? e.target.value : x)))} />
                    <button type="button" className="com-icone-btn perigo" onClick={() => set("condicoes", d.condicoes.filter((_, k) => k !== n))}><Icone nome="lixeira" /></button>
                  </div>
                ))}
                {!travado && <div><button type="button" className="com-btn borda mini" onClick={() => set("condicoes", [...d.condicoes, ""])}><Icone nome="mais" />Adicionar condição</button></div>}
              </div>
            </div>
          </fieldset>

          {/* Linha do tempo */}
          {d.id && (
            <div className="com-secao">
              <h3><Icone nome="calendario" />Linha do tempo</h3>
              <div className="com-linha-tempo">
                {eventos.length === 0 && <span className="dica">Sem registros ainda.</span>}
                {eventos.map((e) => (
                  <div key={e.id} className="com-ev"><i /><div><b>{e.descricao ?? e.tipo}</b><small>{dataBR(e.criado_em, true)}{e.usuario?.nome ? ` · ${e.usuario.nome}` : ""}</small></div></div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Resumo */}
        <aside className="com-resumo">
          <div className="com-resumo-corpo">
            <div className="com-rotulo">Resumo financeiro</div>
            <div style={{ marginTop: ".8rem" }}>
              <div className="lin"><span>Subtotal ({itens.reduce((s, i) => s + i.quantidade, 0)} itens)</span><b>{reais(tot.subtotal + tot.descontoItens)}</b></div>
              {tot.economiaPacotes > 0 && <div className="lin verde"><span>Economia com pacotes</span><b>{reais(tot.economiaPacotes)}</b></div>}
              {tot.descontoItens > 0 && <div className="lin"><span>Descontos nos itens</span><b>− {reais(tot.descontoItens)}</b></div>}
              {tot.descontoGeral > 0 && <div className="lin"><span>Desconto geral</span><b>− {reais(tot.descontoGeral)}</b></div>}
              {tot.taxas.map((t, n) => <div key={n} className="lin"><span>{t.descricao}</span><b>+ {reais(t.valor)}</b></div>)}
            </div>
            <div className="total">
              <div className="k">{tot.temVariavel || tot.temSobOrcamento ? "Investimento estimado" : "Investimento total"}</div>
              <div className="v">{reais(tot.total)}</div>
            </div>
            <div className="parcelas">
              <div><span>Entrada {d.entrada_pct}%</span><b>{reais(tot.entrada)}</b></div>
              <div><span>Na entrega</span><b>{reais(tot.restante)}</b></div>
            </div>
            {tot.verbaMidia > 0 && <div className="midia">Anúncios (pago à plataforma): <b>{reais(tot.verbaMidia)}</b></div>}
            {tot.temSobOrcamento && <div className="alerta"><Icone nome="alerta" />Há itens sem valor definido: o total ainda é parcial.</div>}
            {tot.temVariavel && <div className="alerta"><Icone nome="info" />Itens “a partir de” deixam o valor estimado.</div>}
          </div>
          <div className="com-resumo-acoes">
            {!travado && <button className="com-btn lj" onClick={() => salvar()} disabled={salvando}><Icone nome="check" />{salvando ? "Salvando..." : d.id ? "Salvar alterações" : "Salvar rascunho"}</button>}
            {!travado && (
              <div className="linha2">
                <button className="com-btn vidro" onClick={enviarWhats}><Icone nome="mensagem" />WhatsApp</button>
                <button className="com-btn vidro" onClick={async () => { if (await acao("enviar", { motivo: "manual" })) mostrar("Proposta marcada como enviada."); }}><Icone nome="upload" />Marcar enviada</button>
              </div>
            )}
            {d.status === "aprovado" && <>
              <button className="com-btn lj" onClick={abrirConversao}><Icone nome="raio" />Converter em projeto</button>
              <div style={{ display: "grid", gap: ".5rem" }}>
                <button className="com-btn vidro mini" disabled title="Disponível em uma próxima atualização"><Icone nome="documento" />Gerar contrato<small className="com-breve">em breve</small></button>
                <button className="com-btn vidro mini" disabled title="Disponível em uma próxima atualização"><Icone nome="sacola" />Cobrar entrada online<small className="com-breve">em breve</small></button>
              </div>
            </>}
            {d.status === "convertido" && (
              <div className="com-convertido">
                <div className="cab"><Icone nome="check" />Convertido em projeto</div>
                <div className="itens">
                  <Link href="/clientes"><Icone nome="painel" />{conversao?.cliente_novo ? "Cliente cadastrado" : "Cliente vinculado"}</Link>
                  <Link href="/financeiro"><Icone nome="sacola" />{conversao?.cobrancas?.length ?? 0} cobrança(s) no Financeiro</Link>
                  <Link href="/tarefas"><Icone nome="check" />{conversao?.tarefas?.length ?? 0} tarefa(s) criada(s)</Link>
                </div>
              </div>
            )}
            {d.id && !["aprovado", "convertido", "cancelado", "recusado"].includes(d.status) && (
              <button className="com-btn vidro" onClick={() => setAprovacao({ nome: d.contato_nome, doc: "", ok: false })}><Icone nome="check" />Registrar aprovação</button>
            )}
            {d.id && (
              <div className="linha2">
                {STATUS_ENVIADOS.includes(d.status) && d.status !== "negociacao" && <button className="com-btn vidro mini" onClick={() => acao("negociacao")}>Em negociação</button>}
                <button className="com-btn vidro mini" onClick={() => acao("duplicar")}><Icone nome="duplicar" />Duplicar</button>
                {!["recusado", "cancelado", "convertido"].includes(d.status) && <button className="com-btn vidro mini" onClick={() => { const m = prompt("Motivo da recusa (opcional):"); if (m !== null) acao("recusar", { motivo: m }); }}>Recusado</button>}
                {!["cancelado", "convertido"].includes(d.status) && <button className="com-btn vidro mini" onClick={() => { if (confirm("Cancelar esta proposta?")) acao("cancelar"); }}>Cancelar</button>}
              </div>
            )}
            <div className="linha2">
              <button className="com-btn vidro mini" onClick={() => abrirPdf(false)}><Icone nome="documento" />Ver PDF</button>
              <button className="com-btn vidro mini" onClick={() => abrirPdf(true)}><Icone nome="upload" style={{ transform: "rotate(180deg)" }} />Baixar PDF</button>
            </div>
            {d.id && <button className="com-excluir" onClick={excluir}><Icone nome="lixeira" />Excluir orçamento</button>}
            {d.id && (
              <div className="com-link-cliente">
                <div className="cab"><Icone nome="link" />Link do cliente{linkAtivo ? <span className="on">Ativo</span> : d.link_revogado ? <span className="off">Desativado</span> : <span>Após o envio</span>}</div>
                {d.versao_atual > 0 ? <>
                  <div className="url" title={linkCliente}>{linkCliente.replace(/^https?:\/\//, "")}</div>
                  <div className="linha2">
                    <button className="com-btn vidro mini" disabled={d.link_revogado} onClick={copiarLink}><Icone nome="duplicar" />Copiar</button>
                    <a className="com-btn vidro mini" href={`/proposta/${d.token}?previa=1`} target="_blank" rel="noopener noreferrer"><Icone nome="olho" />Ver como cliente</a>
                  </div>
                  <div className="linha2">
                    {d.link_revogado
                      ? <button className="com-btn vidro mini" onClick={async () => { if (await acao("reativar_link")) mostrar("Link reativado."); }}>Reativar link</button>
                      : <button className="com-btn vidro mini" onClick={async () => { if (confirm("Desativar o link? O cliente não consegue mais abrir a proposta até você reativar.")) { if (await acao("revogar_link")) mostrar("Link desativado."); } }}>Desativar link</button>}
                    <button className="com-btn vidro mini" onClick={async () => { if (confirm("Gerar um link novo? O link anterior para de funcionar na hora.")) { if (await acao("novo_link")) mostrar("Link novo gerado."); } }}>Gerar link novo</button>
                  </div>
                </> : <p>O cliente recebe um link para ver e aprovar online quando a proposta for enviada.</p>}
              </div>
            )}
          </div>
        </aside>
      </div>

      <div className="com-barra-movel">
        <div><span>{tot.temSobOrcamento || tot.temVariavel ? "Estimado" : "Total"}</span><b>{reais(tot.total)}</b></div>
        {!travado && <button className="com-btn lj" onClick={() => salvar()} disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>}
      </div>

      <SeletorItens aberto={seletor} onFechar={() => setSeletor(false)} onAdicionar={adicionar} categorias={categorias} servicos={servicos} pacotes={pacotes} />

      {aprovacao && (
        <div className="com-modal-fundo com" onMouseDown={(e) => { if (e.target === e.currentTarget) setAprovacao(null); }}>
          <div className="com-modal" style={{ maxWidth: 480 }}>
            <div className="com-modal-cab"><div className="tit"><h2>Registrar aprovação</h2><button className="com-icone-btn" onClick={() => setAprovacao(null)}><Icone nome="fechar" /></button></div></div>
            <div style={{ padding: "1rem 1.1rem", display: "grid", gap: ".8rem" }}>
              <p style={{ fontSize: ".86rem", color: "#52525b" }}>Use quando o cliente aprovou por WhatsApp, telefone ou pessoalmente. Fica registrado o valor de <b>{reais(tot.total)}</b> e as condições desta versão. Isso não é assinatura de contrato.</p>
              <div className="com-campo"><label>Quem aprovou</label><input value={aprovacao.nome} onChange={(e) => setAprovacao({ ...aprovacao, nome: e.target.value })} /></div>
              <div className="com-campo"><label>CPF ou CNPJ <span className="dica">(opcional)</span></label><input value={aprovacao.doc} onChange={(e) => setAprovacao({ ...aprovacao, doc: e.target.value })} /></div>
              <label style={{ display: "flex", gap: ".55rem", fontSize: ".84rem", fontWeight: 600, alignItems: "flex-start" }}>
                <input type="checkbox" checked={aprovacao.ok} onChange={(e) => setAprovacao({ ...aprovacao, ok: e.target.checked })} style={{ marginTop: ".2rem" }} />
                Confirmo que o cliente aprovou esta proposta com estes valores e condições.
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: ".5rem" }}>
                <button className="com-btn borda" onClick={() => setAprovacao(null)}>Cancelar</button>
                <button className="com-btn lj" disabled={!aprovacao.ok || !aprovacao.nome.trim()} onClick={async () => { if (await acao("aprovar", { nome: aprovacao.nome, documento: aprovacao.doc })) { setAprovacao(null); mostrar("Aprovação registrada."); } }}><Icone nome="check" />Registrar</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {formConv && (
        <div className="com-modal-fundo com" onMouseDown={(e) => { if (e.target === e.currentTarget && !convertendo) setFormConv(null); }}>
          <div className="com-modal" style={{ maxWidth: 560 }}>
            <div className="com-modal-cab"><div className="tit"><h2>Converter em projeto</h2><button className="com-icone-btn" onClick={() => !convertendo && setFormConv(null)}><Icone nome="fechar" /></button></div></div>
            <div style={{ padding: "1rem 1.1rem", display: "grid", gap: ".9rem" }}>
              <p style={{ fontSize: ".86rem", color: "#52525b" }}>A proposta <b>{d.numero}</b> ({reais(tot.total)}) vira trabalho no sistema. Nada é criado duas vezes: se algo der errado, é só tentar de novo.</p>

              <div className="com-conv-passo">
                <div className="n">1</div>
                <div><b>Cliente</b><span>{d.cliente_id ? `Usa o cliente vinculado${clientes.find((c) => c.id === d.cliente_id) ? ` (${clientes.find((c) => c.id === d.cliente_id)!.nome})` : ""}. Se for prospecto, passa para ativo.` : `Cadastra ${d.contato_empresa || d.contato_nome || "o cliente"} em Clientes, já como ativo.`}</span></div>
              </div>

              <div className="com-conv-passo">
                <div className="n">2</div>
                <div style={{ flex: 1 }}>
                  <label className="com-conv-chave"><input type="checkbox" checked={formConv.cobrancas} onChange={(e) => setFormConv({ ...formConv, cobrancas: e.target.checked })} /><b>Cobranças no Financeiro</b></label>
                  {formConv.cobrancas && (
                    <div className="com-conv-grade">
                      {tot.entrada > 0 && <div className="com-campo"><label>Entrada {d.entrada_pct}% · {reais(tot.entrada)}</label><input type="date" value={formConv.vencEntrada} onChange={(e) => setFormConv({ ...formConv, vencEntrada: e.target.value })} /></div>}
                      {tot.restante > 0 && <div className="com-campo"><label>Saldo na entrega · {reais(tot.restante)}</label><input type="date" value={formConv.vencSaldo} onChange={(e) => setFormConv({ ...formConv, vencSaldo: e.target.value })} /></div>}
                    </div>
                  )}
                  {tot.verbaMidia > 0 && <span className="dica">A verba de anúncios ({reais(tot.verbaMidia)}) é paga direto à plataforma e não vira cobrança.</span>}
                </div>
              </div>

              <div className="com-conv-passo">
                <div className="n">3</div>
                <div style={{ flex: 1 }}>
                  <label className="com-conv-chave"><input type="checkbox" checked={formConv.tarefas} onChange={(e) => setFormConv({ ...formConv, tarefas: e.target.checked })} /><b>Tarefas do projeto</b></label>
                  {formConv.tarefas && <>
                    <span className="dica">Uma tarefa de kickoff e uma para cada item ({itens.length}), com os entregáveis na descrição.</span>
                    <div className="com-conv-grade">
                      <div className="com-campo"><label>Responsável</label>
                        <select value={formConv.responsavel} onChange={(e) => setFormConv({ ...formConv, responsavel: e.target.value })}>
                          <option value="">Sem responsável</option>
                          {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                        </select>
                      </div>
                      <div className="com-campo"><label>Prazo das entregas</label><input type="date" value={formConv.prazo} onChange={(e) => setFormConv({ ...formConv, prazo: e.target.value })} /></div>
                    </div>
                  </>}
                </div>
              </div>

              {erroConv && <div className="com-aviso verm" style={{ margin: 0 }}><Icone nome="alerta" /><div>{erroConv}</div></div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: ".5rem" }}>
                <button className="com-btn borda" onClick={() => setFormConv(null)} disabled={convertendo}>Cancelar</button>
                <button className="com-btn lj" onClick={converter} disabled={convertendo}><Icone nome="raio" />{convertendo ? "Convertendo..." : "Converter"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      <Toast />
    </div>
  );
}
