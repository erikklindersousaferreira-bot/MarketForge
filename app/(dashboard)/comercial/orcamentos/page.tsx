"use client";

// app/(dashboard)/comercial/orcamentos/page.tsx — Lista de orçamentos (tabela e kanban)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { reais } from "@/lib/comercial";
import { COLUNAS, type StatusOrc, dataBR } from "@/lib/orcamento";
import { SeloStatus } from "@/components/comercial/SeloStatus";
import { Icone } from "@/components/comercial/ui";

type Linha = {
  id: string; numero: string; status: StatusOrc; origem: string; titulo: string | null;
  contato_nome: string | null; contato_empresa: string | null; cliente_id: string | null;
  total_centavos: number; tem_sob_orcamento: boolean; validade: string | null; atualizado_em: string; criado_em: string;
  cliente?: { nome: string } | null;
};

export default function OrcamentosPage() {
  const router = useRouter();
  const [lista, setLista] = useState<Linha[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [modo, setModo] = useState<"tabela" | "kanban">("tabela");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<string>("abertos");

  useEffect(() => {
    try { const m = localStorage.getItem("mf-orc-modo"); if (m === "kanban" || m === "tabela") setModo(m); } catch {}
    (async () => {
      const { data, error } = await supabase.from("com_orcamentos")
        .select("id, numero, status, origem, titulo, contato_nome, contato_empresa, cliente_id, total_centavos, tem_sob_orcamento, validade, atualizado_em, criado_em, cliente:cliente_id(nome)")
        .order("atualizado_em", { ascending: false }).limit(500);
      if (error) setErro(error.message.includes("does not exist") ? "Rode os arquivos etapa21 e etapa22 no Supabase." : error.message);
      setLista((data ?? []) as unknown as Linha[]);
      setCarregando(false);
    })();
  }, []);

  async function excluir(o: Linha) {
    const extra = o.status === "convertido" ? "\n\nO cliente, as cobranças e as tarefas criados na conversão continuam no sistema." : "";
    if (!confirm(`Excluir o orçamento ${o.numero} (${nomeDe(o)})?\n\nO histórico, as versões e o link do cliente também são apagados. Não dá para desfazer.${extra}`)) return;
    const r = await fetch("/api/comercial/orcamentos/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: o.id, acao: "excluir" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErro(j.error ?? "Não foi possível excluir."); return; }
    setErro("");
    setLista((l) => l.filter((x) => x.id !== o.id));
  }

  function trocarModo(m: "tabela" | "kanban") { setModo(m); try { localStorage.setItem("mf-orc-modo", m); } catch {} }

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return lista.filter((o) => {
      if (filtro === "abertos" && ["aprovado", "convertido", "recusado", "cancelado", "expirado"].includes(o.status)) return false;
      if (filtro === "aprovados" && !["aprovado", "convertido"].includes(o.status)) return false;
      if (filtro === "catalogo" && o.origem !== "catalogo") return false;
      if (!q) return true;
      return `${o.numero} ${o.titulo ?? ""} ${o.contato_nome ?? ""} ${o.contato_empresa ?? ""} ${o.cliente?.nome ?? ""}`.toLowerCase().includes(q);
    });
  }, [lista, busca, filtro]);

  const negociacao = lista.filter((o) => ["enviado", "visualizado", "negociacao", "alteracao_solicitada", "aguardando_envio"].includes(o.status));
  const aprovados = lista.filter((o) => ["aprovado", "convertido"].includes(o.status));
  const nomeDe = (o: Linha) => o.contato_empresa || o.cliente?.nome || o.contato_nome || "Sem cliente";

  return (
    <div>
      {erro && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erro}</div></div>}

      <div className="com-resumo-kpis">
        <div className="com-kpi"><div className="k"><Icone nome="documento" />Orçamentos</div><div className="v">{lista.length}</div><div className="s">{lista.filter((o) => o.origem === "catalogo").length} vieram do catálogo</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="sacola" />Em negociação</div><div className="v" style={{ fontSize: "1.35rem" }}>{reais(negociacao.reduce((s, o) => s + o.total_centavos, 0))}</div><div className="s">{negociacao.length} proposta(s) com clientes</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="check" />Aprovado</div><div className="v" style={{ fontSize: "1.35rem" }}>{reais(aprovados.reduce((s, o) => s + o.total_centavos, 0))}</div><div className="s">{aprovados.length} proposta(s)</div></div>
      </div>

      <div className="com-barra">
        <div className="com-busca"><Icone nome="busca" /><input placeholder="Buscar por número, cliente ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="com-segmento">
          {[["abertos", "Em aberto"], ["todos", "Todos"], ["aprovados", "Aprovados"], ["catalogo", "Do catálogo"]].map(([k, r]) => (
            <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{r}</button>
          ))}
        </div>
        <div className="com-segmento">
          <button className={modo === "tabela" ? "on" : ""} onClick={() => trocarModo("tabela")} title="Tabela"><Icone nome="layout" /></button>
          <button className={modo === "kanban" ? "on" : ""} onClick={() => trocarModo("kanban")} title="Kanban"><Icone nome="painel" /></button>
        </div>
        <Link href="/comercial/orcamentos/novo" className="com-btn lj"><Icone nome="mais" />Novo orçamento</Link>
      </div>

      {carregando ? <div className="com-carregando"><div /><div /><div /></div>
        : filtrados.length === 0 ? (
          <div className="com-lista"><div className="com-vazio"><Icone nome="documento" /><b>{lista.length ? "Nada encontrado" : "Nenhum orçamento ainda"}</b>{lista.length ? "Tente outro filtro ou busca." : "Crie o primeiro orçamento para um cliente. Os pedidos do catálogo público também vão aparecer aqui."}</div></div>
        ) : modo === "tabela" ? (
          <div className="com-tabela-caixa" style={{ overflowX: "auto" }}>
            <table className="com-tabela">
              <thead><tr><th>Número</th><th>Cliente</th><th>Status</th><th className="esconde">Validade</th><th className="esconde">Atualizado</th><th style={{ textAlign: "right" }}>Total</th><th style={{ width: 44 }} aria-label="Ações" /></tr></thead>
              <tbody>
                {filtrados.map((o) => (
                  <tr key={o.id} onClick={() => router.push(`/comercial/orcamentos/${o.id}`)}>
                    <td><span className="num">{o.numero}</span>{o.origem === "catalogo" && <div className="sec">Catálogo</div>}</td>
                    <td><div style={{ fontWeight: 700 }}>{nomeDe(o)}</div>{o.titulo && <div className="sec">{o.titulo}</div>}</td>
                    <td><SeloStatus s={o.status} validade={o.validade} /></td>
                    <td className="esconde">{dataBR(o.validade)}</td>
                    <td className="esconde sec">{dataBR(o.atualizado_em, true)}</td>
                    <td className="valor">{reais(o.total_centavos)}{o.tem_sob_orcamento && <div className="sec">+ itens a orçar</div>}</td>
                    <td style={{ textAlign: "right" }}><button className="com-icone-btn com-lixo" title="Excluir orçamento" aria-label={`Excluir ${o.numero}`} onClick={(e) => { e.stopPropagation(); excluir(o); }}><Icone nome="lixeira" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="com-kanban">
            {COLUNAS.map((c) => {
              const itens = filtrados.filter((o) => c.status.includes(o.status));
              return (
                <div key={c.titulo} className="com-coluna">
                  <h3>{c.titulo}<span>{itens.length}</span></h3>
                  {itens.map((o) => (
                    <Link key={o.id} href={`/comercial/orcamentos/${o.id}`} className="com-cartao">
                      <div className="topo"><span>{o.numero}</span><SeloStatus s={o.status} validade={o.validade} /></div>
                      <b>{nomeDe(o)}</b>
                      <div className="rod"><span className="com-desc" style={{ marginTop: 0 }}>{o.titulo || dataBR(o.atualizado_em)}</span><span className="valor">{reais(o.total_centavos)}</span></div>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
