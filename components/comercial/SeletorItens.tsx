"use client";

// components/comercial/SeletorItens.tsx — Janela para adicionar serviços, pacotes ou itens personalizados ao orçamento
import { useEffect, useMemo, useState } from "react";
import { type Categoria, type Pacote, type Servico, analisarPacote, reais, rotuloPreco } from "@/lib/comercial";
import { type ItemOrc, novaChave } from "@/lib/orcamento";
import { CampoDinheiro, Icone } from "./ui";
import { paraCentavos } from "@/lib/comercial";

type Aba = "servicos" | "pacotes" | "livre";

export function itemDeServico(s: Servico): ItemOrc {
  return {
    chave: novaChave(), tipo: "servico", servico_id: s.id, pacote_id: null, nome: s.nome,
    descricao: s.descricao_curta || s.descricao, entregaveis: s.entregaveis ?? [], componentes: [],
    tipo_preco: s.tipo_preco, preco_unit_centavos: s.tipo_preco === "sob_orcamento" ? null : s.preco_centavos,
    preco_original_centavos: null, quantidade: Math.max(1, s.qtd_min || 1), desconto_centavos: 0,
    aceita_desconto: s.aceita_desconto, condicoes: s.condicoes ?? [],
  };
}

export function itemDePacote(p: Pacote, servicos: Map<string, Servico>): ItemOrc {
  const itens = (p.itens ?? []).slice().sort((a, b) => a.ordem - b.ordem);
  const a = analisarPacote(p, itens, servicos);
  return {
    chave: novaChave(), tipo: "pacote", servico_id: null, pacote_id: p.id, nome: p.nome,
    descricao: p.descricao, entregaveis: p.beneficios ?? [],
    componentes: itens.map((it) => ({ nome: it.descricao || servicos.get(it.servico_id ?? "")?.nome || "Item", quantidade: it.quantidade })),
    tipo_preco: p.tipo_preco, preco_unit_centavos: p.preco_centavos,
    preco_original_centavos: a.individualCentavos > p.preco_centavos ? a.individualCentavos : null,
    quantidade: 1, desconto_centavos: 0, aceita_desconto: false, condicoes: p.condicoes ?? [],
  };
}

export function SeletorItens({ aberto, onFechar, onAdicionar, categorias, servicos, pacotes }: {
  aberto: boolean; onFechar: () => void; onAdicionar: (i: ItemOrc) => void;
  categorias: Categoria[]; servicos: Servico[]; pacotes: Pacote[];
}) {
  const [aba, setAba] = useState<Aba>("servicos");
  const [busca, setBusca] = useState("");
  const [livre, setLivre] = useState({ nome: "", descricao: "", preco: "", qtd: "1" });
  const [erroLivre, setErroLivre] = useState("");
  const mapa = useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);

  useEffect(() => {
    if (!aberto) return;
    setBusca("");
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [aberto, onFechar]);

  if (!aberto) return null;
  const q = busca.trim().toLowerCase();
  const servAtivos = servicos.filter((s) => s.ativo && !s.arquivado_em && (!q || `${s.nome} ${s.descricao_curta ?? ""}`.toLowerCase().includes(q)));
  const pacAtivos = pacotes.filter((p) => p.ativo && !p.arquivado_em && (!q || `${p.nome} ${p.descricao ?? ""}`.toLowerCase().includes(q)));

  function addLivre() {
    if (!livre.nome.trim()) return setErroLivre("Dê um nome ao item.");
    const preco = livre.preco.trim() ? paraCentavos(livre.preco) : null;
    if (livre.preco.trim() && preco == null) return setErroLivre("Valor inválido.");
    onAdicionar({
      chave: novaChave(), tipo: "personalizado", servico_id: null, pacote_id: null, nome: livre.nome.trim(),
      descricao: livre.descricao.trim() || null, entregaveis: [], componentes: [], tipo_preco: preco == null ? "sob_orcamento" : "fixo",
      preco_unit_centavos: preco, preco_original_centavos: null, quantidade: Math.max(1, Number(livre.qtd) || 1),
      desconto_centavos: 0, aceita_desconto: true,
    });
    setLivre({ nome: "", descricao: "", preco: "", qtd: "1" }); setErroLivre("");
  }

  return (
    <div className="com-modal-fundo com" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="com-modal" role="dialog" aria-modal="true" aria-label="Adicionar item">
        <div className="com-modal-cab">
          <div className="tit"><h2>Adicionar ao orçamento</h2><button className="com-icone-btn" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" /></button></div>
          <div className="com-segmento">
            <button className={aba === "servicos" ? "on" : ""} onClick={() => setAba("servicos")}>Serviços</button>
            <button className={aba === "pacotes" ? "on" : ""} onClick={() => setAba("pacotes")}>Pacotes e combos</button>
            <button className={aba === "livre" ? "on" : ""} onClick={() => setAba("livre")}>Item personalizado</button>
          </div>
          {aba !== "livre" && <div className="com-busca"><Icone nome="busca" /><input autoFocus placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>}
        </div>
        <div className="com-modal-lista">
          {aba === "servicos" && categorias.map((c) => {
            const itens = servAtivos.filter((s) => s.categoria_id === c.id);
            if (!itens.length) return null;
            return (
              <div key={c.id}>
                <div className="com-opcao-grupo">{c.nome}</div>
                {itens.map((s) => (
                  <button key={s.id} className="com-opcao" onClick={() => onAdicionar(itemDeServico(s))}>
                    <span className="com-tile"><Icone nome={s.icone} /></span>
                    <span style={{ minWidth: 0 }}><b>{s.nome}</b><small>{s.descricao_curta}</small></span>
                    <span className="p">{rotuloPreco(s.tipo_preco, s.preco_centavos)}</span>
                  </button>
                ))}
              </div>
            );
          })}
          {aba === "pacotes" && categorias.map((c) => {
            const itens = pacAtivos.filter((p) => p.categoria_id === c.id);
            if (!itens.length) return null;
            return (
              <div key={c.id}>
                <div className="com-opcao-grupo">{c.nome}</div>
                {itens.map((p) => {
                  const a = analisarPacote(p, p.itens ?? [], mapa);
                  return (
                    <button key={p.id} className="com-opcao" onClick={() => onAdicionar(itemDePacote(p, mapa))}>
                      <span className="com-tile"><Icone nome="pacote" /></span>
                      <span style={{ minWidth: 0 }}><b>{p.nome}</b><small>{(p.itens ?? []).map((i) => `${i.quantidade}× ${i.descricao || mapa.get(i.servico_id ?? "")?.nome || ""}`).join(" · ")}</small></span>
                      <span className="p">{p.tipo_preco === "a_partir" ? "A partir de " : ""}{reais(p.preco_centavos)}{a.vantajoso && <small style={{ display: "block" }}>economia {reais(a.economiaCentavos)}</small>}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
          {aba === "livre" && (
            <div style={{ padding: ".75rem", display: "grid", gap: ".8rem" }}>
              <div className="com-campo"><label>Nome do item</label><input value={livre.nome} onChange={(e) => setLivre({ ...livre, nome: e.target.value })} placeholder="Ex.: Locação de equipamento extra" /></div>
              <div className="com-campo"><label>Descrição <span className="dica">(opcional)</span></label><textarea value={livre.descricao} onChange={(e) => setLivre({ ...livre, descricao: e.target.value })} /></div>
              <div className="com-campos">
                <div className="com-campo"><label>Valor unitário <span className="dica">(vazio = a definir)</span></label><CampoDinheiro valor={livre.preco} onChange={(v) => setLivre({ ...livre, preco: v })} /></div>
                <div className="com-campo"><label>Quantidade</label><input inputMode="numeric" value={livre.qtd} onChange={(e) => setLivre({ ...livre, qtd: e.target.value.replace(/\D/g, "") })} /></div>
              </div>
              {erroLivre && <span style={{ color: "#dc2626", fontSize: ".8rem", fontWeight: 600 }}>{erroLivre}</span>}
              <div><button className="com-btn lj" onClick={addLivre}><Icone nome="mais" />Adicionar item</button></div>
            </div>
          )}
          {aba === "servicos" && servAtivos.length === 0 && <div className="com-vazio"><Icone nome="busca" /><b>Nenhum serviço encontrado</b></div>}
          {aba === "pacotes" && pacAtivos.length === 0 && <div className="com-vazio"><Icone nome="busca" /><b>Nenhum pacote encontrado</b></div>}
        </div>
      </div>
    </div>
  );
}
