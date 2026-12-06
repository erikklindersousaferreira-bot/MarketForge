"use client";

// components/catalogo/CatalogoCliente.tsx — Catálogo público interativo (configurador de orçamento)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ICONES_COMERCIAIS, reais } from "@/lib/comercial";
import type { CatalogoPublico, CatPacote, CatServico, LinhaCarrinho } from "@/lib/catalogo";
import { calcularOrcamento, type ItemOrc } from "@/lib/orcamento";
import { sugerirEconomia, sugerirUpgrade, type PacoteRec, type PrecoServico, type Sugestao } from "@/lib/recomendacao";

const UI: Record<string, string> = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
  busca: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.5-4.5"/>',
  sacola: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  whats: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M8.5 9.5c.5 2.5 2.5 4.5 5 5l1.2-1.2a1 1 0 0 1 1-.2l1.6.6a1 1 0 0 1 .6 1V16a1.5 1.5 0 0 1-1.6 1.5A9.5 9.5 0 0 1 6.5 8.1 1.5 1.5 0 0 1 8 6.5h1.3a1 1 0 0 1 1 .6l.6 1.6a1 1 0 0 1-.2 1z"/>',
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4.5M12 8h.01"/>',
  estrela: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  carteira: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M15 12h6v-4h-6a2 2 0 0 0 0 4z"/>',
  lampada: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3v1h6v-1c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z"/>',
  play: '<path d="m9 7 8 5-8 5z"/>',
  link: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>',
  troca: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
};
function Ic({ n, className = "ic", style }: { n: string; className?: string; style?: React.CSSProperties }) {
  return <svg className={className} style={style} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES_COMERCIAIS[n] ?? UI[n] ?? UI.estrela }} />;
}
function Preco({ v }: { v: number }) {
  const [r, c] = (v / 100).toFixed(2).split(".");
  return <span className="cat-preco"><span className="rs">R$</span>{Number(r).toLocaleString("pt-BR")}<span className="cent">,{c}</span></span>;
}

const CHAVE = "mf-catalogo-v1";
type Folha = null | { tipo: "servico"; id: string } | { tipo: "pacote"; id: string } | { tipo: "orcamento" } | { tipo: "finalizar" } | { tipo: "ok" };
type Resultado = { numero: string; whatsapp: string; mensagem: string; totais: { total: number; entrada: number; restante: number; economia: number; parcial: boolean; estimado: boolean } };

function tituloComDestaque(t: string) {
  const p = t.trim().split(" ");
  if (p.length < 4) return <>{t}</>;
  const fim = p.splice(-2).join(" ");
  return <>{p.join(" ")} <span>{fim}</span></>;
}

export function CatalogoCliente({ dados, previa }: { dados: CatalogoPublico; previa?: boolean }) {
  const { categorias, servicos, pacotes, empresa, mostrarPrecos } = dados;
  // começa na primeira categoria que tem itens (lista curta e fácil de entender); "Ver tudo" fica no fim das abas
  const [aba, setAba] = useState<string>(() =>
    categorias.find((c) => servicos.some((s) => s.categoria_id === c.id) || pacotes.some((p) => p.categoria_id === c.id))?.id ?? "todos");
  const [busca, setBusca] = useState("");
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [carrinho, setCarrinho] = useState<LinhaCarrinho[]>([]);
  const [folha, setFolha] = useState<Folha>(null);
  const [toast, setToast] = useState("");
  const [sugIgnorada, setSugIgnorada] = useState("");
  const [form, setForm] = useState({ nome: "", empresa: "", whatsapp: "", cidade: "", email: "", dataDesejada: "", observacoes: "", site: "", consentimento: false });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const aberto = useRef(Date.now());
  const sessao = useRef("");
  const utm = useRef<Record<string, string> | null>(null);
  const toastT = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mapaServ = useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);
  const mapaPac = useMemo(() => new Map(pacotes.map((p) => [p.id, p])), [pacotes]);

  /* ── estado salvo no navegador + origem (UTM) ── */
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE) || "[]") as LinhaCarrinho[];
      setCarrinho(salvo.filter((l) => (l.tipo === "servico" ? mapaServ.has(l.id) : mapaPac.has(l.id)) && l.qtd > 0));
    } catch { /* sem armazenamento: segue normal */ }
    try {
      sessao.current = sessionStorage.getItem("mf-cat-sessao") || Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem("mf-cat-sessao", sessao.current);
      const q = new URLSearchParams(location.search);
      const u: Record<string, string> = {};
      for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) { const v = q.get(k); if (v) u[k] = v.slice(0, 100); }
      if (Object.keys(u).length) sessionStorage.setItem("mf-cat-utm", JSON.stringify(u));
      utm.current = JSON.parse(sessionStorage.getItem("mf-cat-utm") || "null");
    } catch { sessao.current = Math.random().toString(36).slice(2, 12); }
    if (!previa) registrar("catalogo_visita");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(carrinho)); } catch { /* ok */ } }, [carrinho]);

  const registrar = useCallback((tipo: string, extra: Record<string, string> = {}) => {
    if (previa) return;
    try {
      const corpo = JSON.stringify({ tipo, sessao: sessao.current, utm: utm.current, ...extra });
      if (navigator.sendBeacon) navigator.sendBeacon("/api/catalogo/evento", new Blob([corpo], { type: "application/json" }));
      else fetch("/api/catalogo/evento", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, keepalive: true });
    } catch { /* nunca atrapalha */ }
  }, [previa]);

  function avisar(t: string) {
    setToast(t);
    if (toastT.current) clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(""), 2200);
  }

  /* ── carrinho ── */
  const qtdDe = (tipo: "servico" | "pacote", id: string) => carrinho.find((l) => l.tipo === tipo && l.id === id)?.qtd ?? 0;
  function mudar(tipo: "servico" | "pacote", id: string, delta: number) {
    const s = tipo === "servico" ? mapaServ.get(id) : null;
    const min = s?.qtd_min ?? 1, max = s?.qtd_max ?? (tipo === "pacote" ? 20 : 99);
    setCarrinho((l) => {
      const atual = l.find((x) => x.tipo === tipo && x.id === id);
      if (!atual) return delta > 0 ? [...l, { tipo, id, qtd: Math.max(min, 1) }] : l;
      let nova = atual.qtd + delta;
      if (nova < min) nova = 0;
      nova = Math.min(nova, max);
      return nova <= 0 ? l.filter((x) => x !== atual) : l.map((x) => (x === atual ? { ...x, qtd: nova } : x));
    });
    if (delta > 0 && !qtdDe(tipo, id)) {
      const nome = tipo === "servico" ? s?.nome : mapaPac.get(id)?.nome;
      avisar(`Adicionado: ${nome}`);
      registrar("item_adicionado", tipo === "servico" ? { servico_id: id } : { pacote_id: id });
    } else if (delta < 0 && qtdDe(tipo, id) + delta < (s?.qtd_min ?? 1)) {
      registrar("item_removido", tipo === "servico" ? { servico_id: id } : { pacote_id: id });
    }
  }

  /* ── cálculo (estimativa no navegador; o servidor recalcula ao enviar) ── */
  const itensOrc: ItemOrc[] = useMemo(() => carrinho.map((l) => {
    if (l.tipo === "servico") {
      const s = mapaServ.get(l.id)!;
      return { chave: `s:${l.id}`, tipo: "servico", servico_id: l.id, pacote_id: null, nome: s.nome, descricao: null, entregaveis: [], componentes: [],
        tipo_preco: s.tipo_preco, preco_unit_centavos: s.preco, preco_original_centavos: null, quantidade: l.qtd, desconto_centavos: 0, aceita_desconto: true };
    }
    const p = mapaPac.get(l.id)!;
    return { chave: `p:${l.id}`, tipo: "pacote", servico_id: null, pacote_id: l.id, nome: p.nome, descricao: null, entregaveis: [], componentes: [],
      tipo_preco: p.tipo_preco, preco_unit_centavos: p.preco, preco_original_centavos: p.preco_original, quantidade: l.qtd, desconto_centavos: 0, aceita_desconto: false };
  }), [carrinho, mapaServ, mapaPac]);
  const tot = useMemo(() => calcularOrcamento(itensOrc, { desconto_tipo: "valor", desconto_valor: 0, taxas: [], entrada_pct: dados.pagamento.entrada_pct, verba_midia_centavos: 0 }), [itensOrc, dados.pagamento.entrada_pct]);
  const qtdItens = carrinho.reduce((s, l) => s + l.qtd, 0);

  /* ── recomendação de pacotes ── */
  const sugestao: Sugestao | null = useMemo(() => {
    if (!mostrarPrecos) return null;
    const avulsos: Record<string, number> = {};
    for (const l of carrinho) if (l.tipo === "servico") avulsos[l.id] = l.qtd;
    if (!Object.keys(avulsos).length) return null;
    const precos = new Map<string, PrecoServico>();
    for (const s of servicos) precos.set(s.id, { id: s.id, preco: s.preco, tipo_preco: s.tipo_preco, nome: s.nome });
    const recs: PacoteRec[] = pacotes.filter((p) => p.preco != null && p.servicos.every((x) => precos.has(x.id)))
      .map((p) => ({ id: p.id, nome: p.nome, preco: p.preco!, tipo_preco: p.tipo_preco, servicos: p.servicos }));
    return sugerirEconomia(avulsos, recs, precos) ?? sugerirUpgrade(avulsos, recs, precos);
  }, [carrinho, servicos, pacotes, mostrarPrecos]);
  const chaveSug = sugestao ? JSON.stringify([sugestao.tipo, sugestao.consumo, carrinho]) : "";
  const mostrarSug = sugestao && chaveSug !== sugIgnorada;

  function aplicarSugestao() {
    if (!sugestao) return;
    setCarrinho((l) => {
      let novo = l.map((x) => (x.tipo === "servico" && sugestao.consumo[x.id] ? { ...x, qtd: x.qtd - sugestao.consumo[x.id] } : x)).filter((x) => x.qtd > 0);
      const adicionar = sugestao.tipo === "economia" ? sugestao.pacotes.map((p) => ({ id: p.id, vezes: p.vezes })) : [{ id: sugestao.pacote.id, vezes: 1 }];
      for (const a of adicionar) {
        const ja = novo.find((x) => x.tipo === "pacote" && x.id === a.id);
        novo = ja ? novo.map((x) => (x === ja ? { ...x, qtd: x.qtd + a.vezes } : x)) : [...novo, { tipo: "pacote", id: a.id, qtd: a.vezes }];
      }
      return novo;
    });
    avisar("Orçamento atualizado com o pacote");
  }

  /* ── filtros ── */
  const termo = busca.trim().toLowerCase();
  const casa = (t: string) => !termo || t.toLowerCase().includes(termo);
  const catsVisiveis = categorias.filter((c) => aba === "todos" || c.id === aba);
  const resultadosBusca = termo ? {
    servicos: servicos.filter((s) => casa(`${s.nome} ${s.descricao_curta ?? ""} ${s.descricao ?? ""}`)),
    pacotes: pacotes.filter((p) => casa(`${p.nome} ${p.descricao ?? ""} ${p.componentes.map((c) => c.nome).join(" ")}`)),
  } : null;

  // mantém a aba escolhida visível na faixa de abas (rola só a faixa, não a página)
  useEffect(() => {
    const lista = document.querySelector<HTMLElement>(".cat-abas-lista");
    const on = lista?.querySelector<HTMLElement>(".cat-aba.on");
    if (lista && on) lista.scrollTo({ left: on.offsetLeft - lista.clientWidth / 2 + on.clientWidth / 2, behavior: "smooth" });
  }, [aba]);

  function irPara(id: string) {
    setAba(id);
    setBusca(""); setBuscaAberta(false);
    requestAnimationFrame(() => document.getElementById("servicos")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  /* ── envio ── */
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!form.consentimento) return setErro("Marque a autorização para usarmos seus dados neste orçamento.");
    setEnviando(true);
    try {
      const r = await fetch("/api/catalogo/solicitar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, itens: carrinho, abertoEm: aberto.current, sessao: sessao.current, utm: utm.current }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Não foi possível enviar agora.");
      setResultado(j as Resultado);
      setCarrinho([]);
      setFolha({ tipo: "ok" });
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível enviar agora.");
    } finally { setEnviando(false); }
  }

  const linkWhats = (msg?: string) => empresa.whatsapp ? `https://wa.me/${empresa.whatsapp}${msg ? `?text=${encodeURIComponent(msg)}` : ""}` : "";
  const fecharFolha = () => setFolha(null);

  useEffect(() => {
    if (!folha) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFolha(null); };
    document.addEventListener("keydown", esc);
    const antes = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = antes; };
  }, [folha]);

  /* ── peças ── */
  function BotaoQtd({ tipo, id, nome }: { tipo: "servico" | "pacote"; id: string; nome: string }) {
    const q = qtdDe(tipo, id);
    if (!q) return <button className="cat-btn lj cheio" onClick={() => mudar(tipo, id, 1)} aria-label={`Adicionar ${nome} ao orçamento`}><Ic n="mais" />Adicionar</button>;
    return (
      <div className="cat-qtd" role="group" aria-label={`Quantidade de ${nome}`}>
        <button onClick={() => mudar(tipo, id, -1)} aria-label="Diminuir">−</button>
        <b>{q}<small>no orçamento</small></b>
        <button onClick={() => mudar(tipo, id, 1)} aria-label="Aumentar">+</button>
      </div>
    );
  }

  function CardServico({ s }: { s: CatServico }) {
    const q = qtdDe("servico", s.id);
    return (
      <article className={`cat-card${q ? " no" : ""}`}>
        {s.imagem_url && <div className="cat-card-img" style={{ backgroundImage: `url('${s.imagem_url}')` }} role="img" aria-label={s.nome} />}
        <div className="cat-card-corpo">
          <div className="cat-card-topo">
            {!s.imagem_url && <span className="cat-tile"><Ic n={s.icone} /></span>}
            {s.destaque && <span className="cat-selo">Destaque</span>}
          </div>
          <h3>{s.nome}</h3>
          {s.descricao_curta && <p className="desc">{s.descricao_curta}</p>}
          {s.entregaveis.length > 0 && (
            <ul className="cat-check">{s.entregaveis.slice(0, 3).map((e, i) => <li key={i}><Ic n="check" />{e}</li>)}</ul>
          )}
        </div>
        <div className="cat-card-pe">
          <div className="cat-preco-linha">
            <div>
              {s.tipo_preco === "sob_orcamento" ? <span className="cat-preco-sob">Sob orçamento</span>
                : !mostrarPrecos ? <span className="cat-preco-sob">Consulte</span>
                : <>{s.tipo_preco === "a_partir" && <span className="cat-preco-de">A partir de</span>}<Preco v={s.preco ?? 0} /></>}
            </div>
            <div className="cat-prazo">{s.unidade && s.tipo_preco !== "sob_orcamento" && mostrarPrecos ? `por ${s.unidade}` : ""}</div>
          </div>
          {s.prazo && <div className="cat-prazo-linha"><Ic n="relogio" />{s.prazo}</div>}
          <div className="cat-acoes">
            <button className="cat-btn borda" onClick={() => { setFolha({ tipo: "servico", id: s.id }); registrar("item_visto", { servico_id: s.id }); }}>Detalhes</button>
            <BotaoQtd tipo="servico" id={s.id} nome={s.nome} />
          </div>
        </div>
      </article>
    );
  }

  function CardPacote({ p }: { p: CatPacote }) {
    const q = qtdDe("pacote", p.id);
    const valores = mostrarPrecos && p.preco != null ? (
      <div className="cat-pac-valor">
        <div>
          {p.preco_original && <s>Separado {reais(p.preco_original)}</s>}
          {p.tipo_preco === "a_partir" && <span className="cat-preco-de" style={{ color: "rgba(255,255,255,.55)" }}>A partir de</span>}
          <Preco v={p.preco} />
          {p.unitario && <div className="cat-unit">{reais(p.unitario.valor)} por unidade</div>}
        </div>
        {p.economia > 0 && <div className="cat-economia">Economia de {reais(p.economia)}<span>{p.economia_pct.toLocaleString("pt-BR")}% a menos</span></div>}
      </div>
    ) : <div className="cat-pac-valor"><span style={{ fontWeight: 800 }}>Consulte o valor</span></div>;
    const acoes = (
      <div className="cat-acoes">
        <button className="cat-btn vidro" onClick={() => { setFolha({ tipo: "pacote", id: p.id }); registrar("item_visto", { pacote_id: p.id }); }}>Detalhes</button>
        <BotaoQtd tipo="pacote" id={p.id} nome={p.nome} />
      </div>
    );
    if (p.premium) {
      return (
        <article className={`cat-pac premium${q ? " no" : ""}`}>
          <div>
            <div className="rot"><span>Pacote completo</span>{p.destaque && <span>Destaque</span>}</div>
            <h3 style={{ marginTop: ".6rem" }}>{p.nome}</h3>
            {(p.descricao || p.publico_alvo) && <p className="alvo">{p.descricao || p.publico_alvo}</p>}
            <ul style={{ marginTop: "1.2rem" }}>{p.componentes.map((c, i) => <li key={i}><b>{c.servico_id ? `${c.qtd}×` : "+"}</b>{c.nome}</li>)}</ul>
          </div>
          <div className="lado">{valores}{acoes}</div>
        </article>
      );
    }
    return (
      <article className={`cat-pac${q ? " no" : ""}`}>
        <div>
          <div className="rot"><span>Pacote</span>{p.destaque && <span>Destaque</span>}</div>
          <h3 style={{ marginTop: ".55rem" }}>{p.nome}</h3>
          {p.publico_alvo && <p className="alvo">{p.publico_alvo}</p>}
        </div>
        <ul>{p.componentes.map((c, i) => <li key={i}><b>{c.servico_id ? `${c.qtd}×` : "+"}</b>{c.nome}</li>)}</ul>
        {valores}
        {acoes}
      </article>
    );
  }

  function CaixaSugestao({ claro }: { claro?: boolean }) {
    if (!mostrarSug || !sugestao) return null;
    const economia = sugestao.tipo === "economia";
    const nomes = economia ? sugestao.pacotes.map((p) => `${p.vezes > 1 ? `${p.vezes}× ` : ""}${p.nome}`).join(" + ") : sugestao.pacote.nome;
    return (
      <div className="cat-sugestao" style={claro ? undefined : undefined}>
        <b><Ic n={economia ? "estrela" : "lampada"} />{economia ? "Encontramos uma combinação mais vantajosa para você." : "Vale a pena olhar este pacote."}</b>
        {economia ? (
          <p>O {sugestao.pacotes.length > 1 ? "conjunto" : "pacote"} <b>{nomes}</b> inclui os serviços que você escolheu e proporciona uma economia de <strong>{reais(sugestao.economia)}</strong>. Os outros itens continuam no seu orçamento.</p>
        ) : (
          <p>{sugestao.extra > 0 ? <>Por mais <b>{reais(sugestao.extra)}</b>, o pacote <b>{nomes}</b></> : sugestao.extra === 0 ? <>Pelo mesmo valor, o pacote <b>{nomes}</b></> : <>O pacote <b>{nomes}</b> sai <strong>{reais(-sugestao.extra)}</strong> mais barato e</>} inclui também: {sugestao.faltam.map((f) => `${f.qtd}× ${f.nome}`).join(", ")}.</p>
        )}
        <div className="bts">
          <button className="cat-btn lj mini" onClick={aplicarSugestao}><Ic n="troca" />Trocar pelo pacote</button>
          <button className="cat-btn borda mini" onClick={() => setSugIgnorada(chaveSug)}>Agora não</button>
        </div>
      </div>
    );
  }

  function ListaItens({ escuro }: { escuro?: boolean }) {
    return (
      <>
        {carrinho.map((l, k) => {
          const it = itensOrc[k];
          const nome = l.tipo === "servico" ? mapaServ.get(l.id)?.nome : mapaPac.get(l.id)?.nome;
          const lin = tot.linhas[k];
          return (
            <div key={`${l.tipo}:${l.id}`} className="cat-ri">
              <div className="nome">{nome}<small>{l.tipo === "pacote" ? "Pacote" : it.tipo_preco === "a_partir" ? "Valor estimado" : it.preco_unit_centavos == null ? "Sob orçamento" : `${reais(it.preco_unit_centavos)} cada`}</small></div>
              <div className="val">{!mostrarPrecos ? "—" : it.preco_unit_centavos == null ? "A orçar" : reais(lin.total)}</div>
              <div className="mini-qtd" style={escuro ? undefined : undefined}>
                <button onClick={() => mudar(l.tipo, l.id, -1)} aria-label={`Diminuir ${nome}`}>−</button>
                <b>{l.qtd}</b>
                <button onClick={() => mudar(l.tipo, l.id, 1)} aria-label={`Aumentar ${nome}`}>+</button>
              </div>
            </div>
          );
        })}
      </>
    );
  }

  function Totais() {
    if (!mostrarPrecos) return <p className="cat-nota" style={{ color: "rgba(255,255,255,.7)" }}><Ic n="info" />Os valores serão enviados pela equipe junto com a proposta.</p>;
    return (
      <>
        {tot.economiaPacotes > 0 && <div className="l verde"><span>Economia com pacotes</span><b>{reais(tot.economiaPacotes)}</b></div>}
        <div className="cat-total"><span>{tot.temVariavel || tot.temSobOrcamento ? "Valor estimado" : "Valor total"}</span><b>{reais(tot.total)}</b></div>
        <div className="cat-parcelas">
          <div><span>Entrada {dados.pagamento.entrada_pct}%</span>{reais(tot.entrada)}</div>
          <div><span>Na entrega</span>{reais(tot.restante)}</div>
        </div>
        {tot.temSobOrcamento && <p className="cat-nota"><Ic n="info" />Alguns serviços são personalizados: o valor acima é parcial e eles serão avaliados pela equipe.</p>}
        {tot.temVariavel && !tot.temSobOrcamento && <p className="cat-nota"><Ic n="info" />Itens “a partir de” deixam o valor estimado até a equipe confirmar o escopo.</p>}
      </>
    );
  }

  const servFolha = folha?.tipo === "servico" ? mapaServ.get(folha.id) : null;
  const pacFolha = folha?.tipo === "pacote" ? mapaPac.get(folha.id) : null;
  const portfolioDe = (tipo: "s" | "p", id: string) => dados.portfolio.filter((x) => (tipo === "s" ? x.servico_id === id : x.pacote_id === id));

  if (!dados.ativo && !previa) {
    return (
      <div className="cat">
        <header className="cat-hero" style={{ minHeight: "100vh", display: "flex", alignItems: "center" }}>
          <div className="cat-hero-fundo topo" /><div className="cat-hero-vela" />
          <div className="cat-visor"><i /><i /><i /><i /></div>
          <div className="cat-largura" style={{ position: "relative", textAlign: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-branca.png" alt={empresa.nome} style={{ height: 34, margin: "0 auto 2rem", display: "block" }} />
            <h1 style={{ fontSize: "clamp(1.8rem,5vw,2.8rem)", margin: "0 0 1rem" }}>Catálogo em <span>atualização</span></h1>
            <p style={{ margin: "0 auto 2rem" }}>Estamos ajustando nossos serviços. Fale com a gente pelo WhatsApp e montamos seu orçamento.</p>
            {linkWhats() && <a className="cat-btn lj" href={linkWhats("Olá! Quero um orçamento.")} target="_blank" rel="noopener noreferrer"><Ic n="whats" />Falar no WhatsApp</a>}
          </div>
        </header>
      </div>
    );
  }

  return (
    <div className={`cat${qtdItens ? " cat-com-barra" : ""}`}>
      {previa && <div className="cat-aviso-previa">Pré-visualização da equipe{!dados.ativo ? " — o catálogo está desligado para clientes" : ""}. Nada aqui é registrado.</div>}

      <header className="cat-hero">
        {dados.capaUrl ? <div className="cat-hero-fundo" style={{ backgroundImage: `url('${dados.capaUrl}')` }} /> : <div className="cat-hero-fundo topo" />}
        <div className="cat-hero-vela" />
        <div className="cat-visor"><i /><i /></div>
        <div className="cat-largura">
          <div className="cat-topo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-branca.png" alt={empresa.nome} />
            <div className="cat-topo-acoes">
              {empresa.cidade && <span className="cat-hud">{empresa.cidade}</span>}
              {linkWhats() && <a className="cat-btn vidro mini" href={linkWhats("Olá! Vim pelo catálogo e quero tirar uma dúvida.")} target="_blank" rel="noopener noreferrer"><Ic n="whats" />Atendimento</a>}
              <button className="cat-btn vidro mini cat-sacola" onClick={() => setFolha({ tipo: "orcamento" })} aria-label={`Ver orçamento, ${qtdItens} itens`}>
                <Ic n="sacola" />{qtdItens > 0 && <em>{qtdItens}</em>}
              </button>
            </div>
          </div>
          <div className="cat-hero-conteudo">
            <div className="cat-rotulo">Catálogo de serviços</div>
            <h1>{tituloComDestaque(dados.titulo)}</h1>
            {dados.texto && <p>{dados.texto}</p>}
            <div className="cat-hero-botoes">
              <a className="cat-btn lj" href="#servicos" onClick={(e) => { e.preventDefault(); document.getElementById("categorias")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><Ic n="sacola" />Montar meu orçamento<Ic n="seta" /></a>
              {linkWhats() && <a className="cat-btn vidro" href={linkWhats("Olá! Vim pelo catálogo e quero conversar sobre um projeto.")} target="_blank" rel="noopener noreferrer"><Ic n="whats" />Falar com a equipe</a>}
            </div>
          </div>
          <div className="cat-fatos">
            <div className="cat-fato"><Ic n="grid" /><div><b>{servicos.length} serviços e {pacotes.length} pacotes</b>Marketing, vídeo, design e tecnologia</div></div>
            {dados.pagamento.texto && <div className="cat-fato"><Ic n="carteira" /><div><b>Pagamento facilitado</b>{dados.pagamento.texto}</div></div>}
            <div className="cat-fato"><Ic n="relogio" /><div><b>Orçamento na hora</b>Valores calculados enquanto você escolhe</div></div>
          </div>
        </div>
      </header>

      <nav className="cat-abas" id="categorias" aria-label="Categorias">
        <div className="cat-largura cat-abas-in">
          <div className="cat-abas-lista" role="tablist">
            {categorias.filter((c) => servicos.some((s) => s.categoria_id === c.id) || pacotes.some((p) => p.categoria_id === c.id)).map((c) => (
              <button key={c.id} role="tab" aria-selected={aba === c.id} className={`cat-aba${aba === c.id ? " on" : ""}`} onClick={() => irPara(c.id)}><Ic n={c.icone} />{c.nome}</button>
            ))}
            <button role="tab" aria-selected={aba === "todos"} className={`cat-aba${aba === "todos" ? " on" : ""}`} onClick={() => irPara("todos")}><Ic n="grid" />Ver tudo</button>
          </div>
          <div className={`cat-busca${buscaAberta || busca ? " aberta" : ""}`}>
            <Ic n="busca" />
            <input type="search" placeholder="Buscar serviço" value={busca} aria-label="Buscar serviço ou pacote"
              onFocus={() => setBuscaAberta(true)} onBlur={() => !busca && setBuscaAberta(false)}
              onChange={(e) => { setBusca(e.target.value); if (e.target.value) setAba("todos"); }} />
          </div>
        </div>
      </nav>

      <div className="cat-largura cat-corpo" id="servicos">
        <main>
          {resultadosBusca ? (
            <section className="cat-secao">
              <div className="cat-secao-cab"><div><div className="n"><Ic n="busca" />Busca</div><h2>Resultados para “{busca}”</h2></div></div>
              {!resultadosBusca.servicos.length && !resultadosBusca.pacotes.length && (
                <div className="cat-vazio"><Ic n="busca" /><b>Nada encontrado</b>Tente outra palavra ou fale com a equipe pelo WhatsApp.</div>
              )}
              {resultadosBusca.servicos.length > 0 && <div className="cat-grade">{resultadosBusca.servicos.map((s) => <CardServico key={s.id} s={s} />)}</div>}
              {resultadosBusca.pacotes.length > 0 && <><div className="cat-sub">Pacotes</div><div className="cat-pacotes">{resultadosBusca.pacotes.map((p) => <CardPacote key={p.id} p={p} />)}</div></>}
            </section>
          ) : catsVisiveis.map((c, n) => {
            const ss = servicos.filter((s) => s.categoria_id === c.id).sort((a, b) => Number(b.destaque) - Number(a.destaque));
            const ps = pacotes.filter((p) => p.categoria_id === c.id).sort((a, b) => Number(b.premium) - Number(a.premium) || Number(b.destaque) - Number(a.destaque));
            if (!ss.length && !ps.length) return null;
            return (
              <section key={c.id} className="cat-secao" id={`cat-${c.slug}`}>
                <div className="cat-secao-cab">
                  <div>
                    <div className="n"><Ic n={c.icone} />{String(n + 1).padStart(2, "0")}</div>
                    <h2>{c.nome}</h2>
                    {c.descricao && <p>{c.descricao}</p>}
                  </div>
                </div>
                {ss.length > 0 && <div className="cat-grade">{ss.map((s) => <CardServico key={s.id} s={s} />)}</div>}
                {ps.length > 0 && <>
                  {ss.length > 0 && <div className="cat-sub">Pacotes com economia</div>}
                  <div className="cat-pacotes">{ps.map((p) => <CardPacote key={p.id} p={p} />)}</div>
                </>}
              </section>
            );
          })}
        </main>

        <aside className="cat-resumo" aria-label="Seu orçamento">
          <div className="cat-resumo-cab"><h3>Seu orçamento</h3><span>{qtdItens} {qtdItens === 1 ? "item" : "itens"}</span></div>
          {carrinho.length === 0 ? (
            <div className="cat-resumo-vazio"><Ic n="sacola" />Escolha os serviços que sua empresa precisa. O valor aparece aqui na hora, e você pode mudar as quantidades quando quiser.</div>
          ) : <>
            <div className="cat-resumo-itens"><ListaItens escuro /></div>
            <CaixaSugestao />
            <div className="cat-totais"><Totais /></div>
            <div className="cat-resumo-pe">
              <button className="cat-btn lj cheio" onClick={() => { setErro(""); setFolha({ tipo: "finalizar" }); }}>Solicitar orçamento<Ic n="seta" /></button>
              <small>É uma solicitação, não uma contratação. A equipe confirma tudo com você.</small>
            </div>
          </>}
        </aside>
      </div>

      <footer className="cat-rodape">
        <div className="cat-largura">
          <div className="cat-rodape-in">
            <h3>Não achou o que precisa? <span>A gente monta com você.</span></h3>
            {linkWhats() && <a className="cat-btn lj" href={linkWhats("Olá! Vim pelo catálogo e quero um projeto personalizado.")} target="_blank" rel="noopener noreferrer"><Ic n="whats" />Conversar no WhatsApp</a>}
          </div>
          <small>{empresa.nome}{empresa.cidade ? ` · ${empresa.cidade}` : ""}{empresa.instagram ? ` · ${empresa.instagram}` : ""}{empresa.email ? ` · ${empresa.email}` : ""}</small>
        </div>
      </footer>

      {qtdItens > 0 && !folha && (
        <div className="cat-barra">
          <button className="info" onClick={() => setFolha({ tipo: "orcamento" })} aria-label="Ver orçamento">
            <span>{qtdItens} {qtdItens === 1 ? "item" : "itens"} · ver orçamento</span>
            <b>{mostrarPrecos ? reais(tot.total) : "Ver itens"}</b>
          </button>
          <button className="cat-btn lj" onClick={() => { setErro(""); setFolha({ tipo: "finalizar" }); }}>Continuar<Ic n="seta" /></button>
        </div>
      )}

      {toast && <div className="cat-toast" role="status"><Ic n="check" />{toast}</div>}

      {folha && (
        <div className="cat-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) fecharFolha(); }}>
          <div className="cat-folha" role="dialog" aria-modal="true">
            {(servFolha || pacFolha) && (() => {
              const it = (servFolha ?? pacFolha)!;
              const port = servFolha ? portfolioDe("s", servFolha.id) : portfolioDe("p", pacFolha!.id);
              return <>
                <div className="cat-folha-cab">
                  <button className="fechar" onClick={fecharFolha} aria-label="Fechar"><Ic n="fechar" /></button>
                  <div className="cat-rotulo">{pacFolha ? "Pacote" : categorias.find((c) => c.id === servFolha!.categoria_id)?.nome}</div>
                  <h2>{it.nome}</h2>
                </div>
                <div className="cat-folha-corpo">
                  {(servFolha?.descricao || pacFolha?.descricao) && <div className="cat-bloco"><p>{servFolha?.descricao || pacFolha?.descricao}</p></div>}
                  {pacFolha && <div className="cat-bloco"><h4>O que está incluso</h4><ul className="cat-check">{pacFolha.componentes.map((c, i) => <li key={i}><Ic n="check" />{c.servico_id ? `${c.qtd}× ` : ""}{c.nome}</li>)}</ul></div>}
                  {servFolha && servFolha.entregaveis.length > 0 && <div className="cat-bloco"><h4>O que você recebe</h4><ul className="cat-check">{servFolha.entregaveis.map((e, i) => <li key={i}><Ic n="check" />{e}</li>)}</ul></div>}
                  {it.beneficios.length > 0 && <div className="cat-bloco"><h4>{pacFolha ? "Benefícios" : "Por que contratar"}</h4><ul className="cat-check">{it.beneficios.map((e, i) => <li key={i}><Ic n="check" />{e}</li>)}</ul></div>}
                  {it.prazo && <div className="cat-bloco"><h4>Prazo estimado</h4><p>{it.prazo}</p></div>}
                  {it.condicoes.length > 0 && <div className="cat-bloco"><h4>Condições</h4><ul className="cat-condicoes">{it.condicoes.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
                  {port.length > 0 && (
                    <div className="cat-bloco"><h4>Trabalhos realizados</h4>
                      <div className="cat-portfolio">
                        {port.map((x) => (
                          <a key={x.id} href={x.url} target="_blank" rel="noopener noreferrer" className={x.tipo === "link" && !x.capa_url ? "link" : ""}
                            style={x.capa_url || x.tipo === "imagem" ? { backgroundImage: `url('${x.capa_url || x.url}')` } : undefined}>
                            {x.tipo === "video" && <span className="play"><Ic n="play" /></span>}
                            {x.tipo === "link" && !x.capa_url && <span className="play" style={{ fontSize: "1.6rem" }}><Ic n="link" /></span>}
                            <span>{x.titulo}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="cat-folha-pe">
                  <div className="cat-folha-preco">
                    <div>
                      {servFolha ? (servFolha.tipo_preco === "sob_orcamento" ? <span className="cat-preco-sob">Sob orçamento</span> : !mostrarPrecos ? <span className="cat-preco-sob">Consulte</span> : <>{servFolha.tipo_preco === "a_partir" && <span className="cat-preco-de">A partir de</span>}<Preco v={servFolha.preco ?? 0} /></>)
                        : mostrarPrecos && pacFolha!.preco != null ? <>{pacFolha!.preco_original && <s style={{ fontSize: ".8rem", color: "#a1a1aa", display: "block" }}>Separado {reais(pacFolha!.preco_original)}</s>}<Preco v={pacFolha!.preco} /></> : <span className="cat-preco-sob">Consulte</span>}
                    </div>
                    {pacFolha && pacFolha.economia > 0 && <span className="cat-selo" style={{ color: "#15803d", borderColor: "#86efac" }}>Economia de {reais(pacFolha.economia)}</span>}
                  </div>
                  <BotaoQtd tipo={servFolha ? "servico" : "pacote"} id={it.id} nome={it.nome} />
                </div>
              </>;
            })()}

            {folha.tipo === "orcamento" && <>
              <div className="cat-folha-cab">
                <button className="fechar" onClick={fecharFolha} aria-label="Fechar"><Ic n="fechar" /></button>
                <div className="cat-rotulo">{qtdItens} {qtdItens === 1 ? "item" : "itens"}</div>
                <h2>Seu orçamento</h2>
              </div>
              <div className="cat-folha-corpo">
                {carrinho.length === 0 ? <div className="cat-vazio"><Ic n="sacola" /><b>Seu orçamento está vazio</b>Adicione serviços ou pacotes do catálogo.</div> : <>
                  <div><ListaItens /></div>
                  <CaixaSugestao claro />
                  <div className="cat-caixa-total"><div className="cat-totais" style={{ padding: 0, margin: 0, border: 0 }}><Totais /></div></div>
                </>}
              </div>
              <div className="cat-folha-pe">
                {carrinho.length > 0 && <button className="cat-btn lj cheio" onClick={() => { setErro(""); setFolha({ tipo: "finalizar" }); }}>Solicitar orçamento<Ic n="seta" /></button>}
                <button className="cat-btn borda cheio" onClick={fecharFolha}>Continuar escolhendo</button>
              </div>
            </>}

            {folha.tipo === "finalizar" && (
              <form onSubmit={enviar} style={{ display: "contents" }}>
                <div className="cat-folha-cab">
                  <button type="button" className="fechar" onClick={fecharFolha} aria-label="Fechar"><Ic n="fechar" /></button>
                  <div className="cat-rotulo">Último passo</div>
                  <h2>Para quem é o orçamento?</h2>
                </div>
                <div className="cat-folha-corpo">
                  <div className="cat-form">
                    <div className="cat-campo"><label htmlFor="f-nome">Seu nome</label><input id="f-nome" required autoComplete="name" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></div>
                    <div className="duas">
                      <div className="cat-campo"><label htmlFor="f-emp">Empresa</label><input id="f-emp" autoComplete="organization" value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} /></div>
                      <div className="cat-campo"><label htmlFor="f-cid">Cidade</label><input id="f-cid" autoComplete="address-level2" value={form.cidade} onChange={(e) => setForm({ ...form, cidade: e.target.value })} placeholder="Marabá" /></div>
                    </div>
                    <div className="duas">
                      <div className="cat-campo"><label htmlFor="f-wpp">WhatsApp</label><input id="f-wpp" required type="tel" inputMode="tel" autoComplete="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="(94) 9 9999-9999" /></div>
                      <div className="cat-campo"><label htmlFor="f-mail">E-mail <span>(opcional)</span></label><input id="f-mail" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
                    </div>
                    <div className="cat-campo"><label htmlFor="f-data">Data desejada <span>(opcional)</span></label><input id="f-data" type="date" value={form.dataDesejada} onChange={(e) => setForm({ ...form, dataDesejada: e.target.value })} /></div>
                    <div className="cat-campo"><label htmlFor="f-obs">Conte um pouco sobre o projeto <span>(opcional)</span></label><textarea id="f-obs" value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} placeholder="Ex.: é para a inauguração da nova loja, em janeiro." /></div>
                    <input className="cat-isca" tabIndex={-1} autoComplete="off" aria-hidden="true" name="site" value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })} />
                    <label className="cat-consent"><input type="checkbox" checked={form.consentimento} onChange={(e) => setForm({ ...form, consentimento: e.target.checked })} />Autorizo a {empresa.nome} a usar estes dados apenas para responder e acompanhar este orçamento.</label>
                    {erro && <div className="cat-erro" role="alert">{erro}</div>}
                  </div>
                </div>
                <div className="cat-folha-pe">
                  {mostrarPrecos && <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".9rem" }}><span style={{ color: "#71717a" }}>{qtdItens} {qtdItens === 1 ? "item" : "itens"} · {tot.temSobOrcamento || tot.temVariavel ? "estimado" : "total"}</span><b>{reais(tot.total)}</b></div>}
                  <button type="submit" className="cat-btn lj cheio" disabled={enviando || !carrinho.length}>{enviando ? "Registrando..." : "Enviar solicitação"}<Ic n="seta" /></button>
                </div>
              </form>
            )}

            {folha.tipo === "ok" && resultado && <>
              <div className="cat-folha-cab">
                <button className="fechar" onClick={fecharFolha} aria-label="Fechar"><Ic n="fechar" /></button>
                <div className="cat-rotulo">Tudo certo</div>
                <h2>Solicitação registrada</h2>
              </div>
              <div className="cat-folha-corpo">
                <div className="cat-ok">
                  <div className="selo"><Ic n="check" /></div>
                  <h3>Recebemos seu pedido!</h3>
                  <div className="num">{resultado.numero}</div>
                  <p>Seu orçamento já está com a nossa equipe. Para agilizar, envie o resumo pelo WhatsApp: a mensagem já vai pronta e organizada.</p>
                </div>
                {mostrarPrecos && (
                  <div className="cat-caixa-total"><div className="cat-totais" style={{ padding: 0, margin: 0, border: 0 }}>
                    {resultado.totais.economia > 0 && <div className="l verde"><span>Economia com pacotes</span><b>{reais(resultado.totais.economia)}</b></div>}
                    <div className="cat-total"><span>{resultado.totais.parcial || resultado.totais.estimado ? "Valor estimado" : "Valor total"}</span><b>{reais(resultado.totais.total)}</b></div>
                    <div className="cat-parcelas"><div><span>Entrada</span>{reais(resultado.totais.entrada)}</div><div><span>Na entrega</span>{reais(resultado.totais.restante)}</div></div>
                  </div></div>
                )}
              </div>
              <div className="cat-folha-pe">
                {resultado.whatsapp && <a className="cat-btn lj cheio" href={`https://wa.me/${resultado.whatsapp}?text=${encodeURIComponent(resultado.mensagem)}`} target="_blank" rel="noopener noreferrer"><Ic n="whats" />Enviar resumo no WhatsApp</a>}
                <button className="cat-btn borda cheio" onClick={fecharFolha}>Voltar ao catálogo</button>
              </div>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
