"use client";

// app/(dashboard)/comercial/relatorios/page.tsx — Relatórios comerciais com dados reais (período e origem)
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { reais } from "@/lib/comercial";
import { dataBR, STATUS } from "@/lib/orcamento";
import { calcularRelatorio, periodo, PERIODOS, type ChavePeriodo } from "@/lib/relatorio-comercial";
import { carregarDadosRelatorio, type DadosRelatorio } from "@/components/comercial/dadosRelatorio";
import { Barras, Colunas, reaisCompacto } from "@/components/comercial/Graficos";
import { Icone } from "@/components/comercial/ui";
import { SeloStatus } from "@/components/comercial/SeloStatus";

type Origem = "todas" | "catalogo" | "interno";
const pct = (v: number | null) => (v == null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const dias = (v: number | null) => (v == null ? "—" : v < 1 ? "menos de 1 dia" : `${Math.round(v)} ${Math.round(v) === 1 ? "dia" : "dias"}`);

export default function RelatoriosComerciais() {
  const [chave, setChave] = useState<ChavePeriodo>("30d");
  const [origem, setOrigem] = useState<Origem>("todas");
  const [dados, setDados] = useState<DadosRelatorio | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    try {
      const s = localStorage.getItem("mf-com-rel");
      if (s) { const j = JSON.parse(s); if (PERIODOS.some((p) => p.chave === j.chave)) setChave(j.chave); if (["todas", "catalogo", "interno"].includes(j.origem)) setOrigem(j.origem); }
    } catch { /* sem preferência salva */ }
  }, []);
  useEffect(() => { try { localStorage.setItem("mf-com-rel", JSON.stringify({ chave, origem })); } catch { /* ok */ } }, [chave, origem]);

  const p = useMemo(() => periodo(chave), [chave]);
  useEffect(() => {
    let vivo = true;
    setCarregando(true); setErro("");
    carregarDadosRelatorio(p.de)
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { if (vivo) setErro(String(e?.message ?? e).includes("does not exist") ? "Rode os arquivos SQL do comercial no Supabase." : `Não foi possível carregar: ${e?.message ?? e}`); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [p.de]);

  const r = useMemo(() => (dados ? calcularRelatorio({ ...dados, p, origem }) : null), [dados, p, origem]);
  const unidade = p.agrupar === "dia" ? "dia" : p.agrupar === "semana" ? "semana" : "mês";

  return (
    <div>
      <div className="com-rel-filtros">
        <div className="com-segmento" role="group" aria-label="Período">
          {PERIODOS.map((x) => <button key={x.chave} className={chave === x.chave ? "on" : ""} onClick={() => setChave(x.chave)}>{x.rotulo}</button>)}
        </div>
        <div className="com-segmento" role="group" aria-label="Origem">
          {([["todas", "Todas as origens"], ["catalogo", "Catálogo"], ["interno", "Equipe"]] as [Origem, string][]).map(([k, t]) =>
            <button key={k} className={origem === k ? "on" : ""} onClick={() => setOrigem(k)}>{t}</button>)}
        </div>
      </div>
      <p className="com-rel-nota"><Icone nome="info" /><span>Os números consideram os orçamentos <b>criados no período</b>{p.de ? ` (desde ${dataBR(p.de)})` : ""}. Cancelados ficam de fora. Propostas paradas e em aberto mostram a situação de hoje.</span></p>

      {erro && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erro}</div></div>}
      {carregando && !r && <div className="com-carregando"><div /><div /><div /><div /></div>}

      {r && (
        <div style={{ opacity: carregando ? .55 : 1, transition: "opacity .2s" }}>
          <div className="com-kpis com-rel-kpis">
            <div className="com-kpi destaque"><div className="k"><Icone nome="sacola" />Valor aprovado</div><div className="v">{reais(r.kpis.valorAprovado)}</div><div className="s">{r.kpis.aprovados} proposta{r.kpis.aprovados === 1 ? "" : "s"} aprovada{r.kpis.aprovados === 1 ? "" : "s"}</div></div>
            <div className="com-kpi"><div className="k"><Icone nome="grafico" />Conversão</div><div className="v">{pct(r.kpis.conversao)}</div><div className="s">{r.kpis.aprovados} de {r.kpis.enviados} enviada{r.kpis.enviados === 1 ? "" : "s"}</div></div>
            <div className="com-kpi"><div className="k"><Icone nome="etiqueta" />Ticket médio</div><div className="v">{r.kpis.aprovados ? reais(r.kpis.ticket) : "—"}</div><div className="s">por proposta aprovada</div></div>
            <div className="com-kpi"><div className="k"><Icone nome="documento" />Orçamentos</div><div className="v">{r.kpis.criados}</div><div className="s">{r.kpis.solicitacoes} pelo catálogo · {r.kpis.recusados} recusado{r.kpis.recusados === 1 ? "" : "s"}</div></div>
            <div className="com-kpi"><div className="k"><Icone nome="calendario" />Até aprovar</div><div className="v" style={{ fontSize: "1.35rem", paddingTop: ".3rem" }}>{dias(r.kpis.diasAteAprovar)}</div><div className="s">mediana do envio à aprovação</div></div>
            <div className="com-kpi"><div className="k"><Icone nome="mensagem" />Com o cliente agora</div><div className="v">{r.kpis.abertosQtd}</div><div className="s">{reais(r.kpis.abertosValor)} em negociação</div></div>
          </div>

          <div className="com-rel-grade">
            <div className="com-painel larga">
              <h2>Valor aprovado por {unidade}</h2>
              <div className="sub">Pela data de criação do orçamento. Passe o mouse (ou toque) nas colunas para ver os detalhes.</div>
              {r.serie.length && r.serie.some((s) => s.criados > 0)
                ? <Colunas titulo={`Valor aprovado por ${unidade}`} formatar={reaisCompacto}
                    dados={r.serie.map((s) => ({ rotulo: s.rotulo, valor: s.valorAprovado, dica: <><span>{s.criados} orçamento{s.criados === 1 ? "" : "s"} criado{s.criados === 1 ? "" : "s"}</span><span>{s.aprovados} aprovado{s.aprovados === 1 ? "" : "s"}</span><span className="v">{reais(s.valorAprovado)}</span></> }))} />
                : <div className="com-graf-vazio">Nenhum orçamento criado neste período.</div>}
            </div>

            <div className="com-painel">
              <h2>Funil do catálogo</h2>
              <div className="sub">Visitas e pedidos contados por sessão (sem dados pessoais).</div>
              <Barras vazio="Ainda sem visitas no catálogo neste período."
                linhas={r.funil.map((f, i) => ({ rotulo: f.etapa, valor: f.valor, extra: i > 0 && r.funil[i - 1].valor > 0 ? pct((f.valor / r.funil[i - 1].valor) * 100) : undefined }))} />
            </div>

            <div className="com-painel">
              <h2>Propostas paradas</h2>
              <div className="sub">Com o cliente há 3 dias ou mais, sem resposta.</div>
              {r.parados.length === 0
                ? <div className="com-graf-vazio">Nenhuma proposta parada. Tudo em dia.</div>
                : <div className="com-parados">
                    {r.parados.slice(0, 8).map((o) => (
                      <Link key={o.id} href={`/comercial/orcamentos/${o.id}`} className="com-parado">
                        <div><b>{o.contato_empresa || o.contato_nome || o.numero}</b><span>{o.numero} · {reais(o.total_centavos)}</span></div>
                        <div className="d"><SeloStatus s={o.status} /><small>há {o.dias} dias</small></div>
                      </Link>
                    ))}
                    {r.parados.length > 8 && <Link href="/comercial/orcamentos" className="com-btn borda mini">Ver todas ({r.parados.length})</Link>}
                  </div>}
            </div>

            <div className="com-painel larga">
              <h2>Serviços e pacotes mais orçados</h2>
              <div className="sub">Em quantos orçamentos do período cada item apareceu e quanto foi aprovado.</div>
              {r.itensRank.length === 0 ? <div className="com-graf-vazio">Sem itens orçados neste período.</div> : (
                <div className="com-tabela-caixa" style={{ overflowX: "auto" }}>
                  <table className="com-tabela com-rel-tabela">
                    <thead><tr><th>Item</th><th className="d">Orçamentos</th><th className="d">Quantidade</th><th className="d">Aprovados</th><th className="d">Valor aprovado</th></tr></thead>
                    <tbody>
                      {r.itensRank.slice(0, 12).map((x, i) => (
                        <tr key={i}><td><b>{x.nome}</b>{x.tipo === "pacote" && <span className="com-tag lj" style={{ marginLeft: ".4rem" }}>Pacote</span>}</td><td className="d">{x.orcamentos}</td><td className="d">{x.qtd}</td><td className="d">{x.aprovados}</td><td className="d num">{reais(x.valorAprovado)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="com-painel">
              <h2>Mais procurados no catálogo</h2>
              <div className="sub">Aberturas de detalhes e itens adicionados ao orçamento.</div>
              <Barras vazio="Sem interações no catálogo neste período." linhas={r.interesse.slice(0, 8).map((x) => ({ rotulo: x.nome, valor: x.n }))} />
            </div>

            <div className="com-painel">
              <h2>De onde vêm os orçamentos</h2>
              <div className="sub">Pela origem do link do catálogo (utm_source). Ex.: <code>/catalogo?utm_source=instagram</code></div>
              {r.origens.length === 0 ? <div className="com-graf-vazio">Sem orçamentos neste período.</div> : (
                <div className="com-origens">
                  {r.origens.map((x) => (
                    <div key={x.origem} className="com-origem">
                      <div><b>{x.origem}</b><span>{x.orcamentos} orçamento{x.orcamentos === 1 ? "" : "s"} · {x.aprovados} aprovado{x.aprovados === 1 ? "" : "s"}{x.enviados ? ` · ${pct((x.aprovados / x.enviados) * 100)}` : ""}</span></div>
                      <b className="num">{reais(x.valorAprovado)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="com-painel">
              <h2>Situação dos orçamentos</h2>
              <div className="sub">Status atual dos orçamentos criados no período.</div>
              {r.porStatus.length === 0 ? <div className="com-graf-vazio">Sem orçamentos neste período.</div> : (
                <div className="com-origens">
                  {r.porStatus.map(([s, n]) => (
                    <div key={s} className="com-origem"><div><SeloStatus s={s} /></div><b className="num">{n}</b></div>
                  ))}
                </div>
              )}
              {r.kpis.cancelados > 0 && <p className="dica" style={{ marginTop: ".6rem", fontSize: ".76rem", color: "#a1a1aa" }}>{r.kpis.cancelados} cancelado{r.kpis.cancelados === 1 ? "" : "s"} não entra{r.kpis.cancelados === 1 ? "" : "m"} nos números acima.</p>}
            </div>
          </div>
          <p className="com-rel-nota" style={{ marginTop: "1rem" }}><Icone nome="info" /><span>{STATUS.convertido.rotulo} conta como aprovado. Valores em reais, sem a verba de anúncios.</span></p>
        </div>
      )}
    </div>
  );
}
