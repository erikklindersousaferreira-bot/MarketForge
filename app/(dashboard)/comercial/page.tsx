"use client";

// app/(dashboard)/comercial/page.tsx — Visão geral da Central Comercial (somente dados reais)
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { type ConfigEmpresa, type Pacote, type PacoteItem, type Servico, analisarPacote } from "@/lib/comercial";
import { Icone } from "@/components/comercial/ui";

type Pend = { ok: boolean; texto: string; href: string; acao: string };

export default function ComercialVisaoGeral() {
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [empresa, setEmpresa] = useState<Partial<ConfigEmpresa>>({});
  const [portfolio, setPortfolio] = useState(0);
  const [qtdOrc, setQtdOrc] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      const [s, p, i, cfg, port] = await Promise.all([
        supabase.from("com_servicos").select("*"),
        supabase.from("com_pacotes").select("*"),
        supabase.from("com_pacote_itens").select("*"),
        supabase.from("com_config").select("chave, valor").eq("chave", "empresa"),
        supabase.from("com_portfolio").select("id", { count: "exact", head: true }),
      ]);
      const orc = await supabase.from("com_orcamentos").select("id", { count: "exact", head: true });
      setQtdOrc(orc.count ?? 0);
      const e = s.error || p.error;
      if (e) setErro(e.message.includes("does not exist") ? "As tabelas do comercial ainda não existem. Rode o arquivo etapa21-comercial.sql no Supabase (SQL Editor)." : e.message);
      const itens = (i.data ?? []) as PacoteItem[];
      setServicos((s.data ?? []) as Servico[]);
      setPacotes(((p.data ?? []) as Pacote[]).map((x) => ({ ...x, itens: itens.filter((it) => it.pacote_id === x.id) })));
      setEmpresa(((cfg.data ?? [])[0] as { valor?: ConfigEmpresa } | undefined)?.valor ?? {});
      setPortfolio(port.count ?? 0);
      setCarregando(false);
    })();
  }, []);

  const mapa = useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);
  const ativos = servicos.filter((s) => s.ativo && !s.arquivado_em);
  const noCatalogo = ativos.filter((s) => s.publico);
  const sobOrcamento = ativos.filter((s) => s.tipo_preco === "sob_orcamento");
  const pacAtivos = pacotes.filter((p) => p.ativo && !p.arquivado_em);
  const analises = pacAtivos.map((p) => ({ p, a: analisarPacote(p, p.itens ?? [], mapa) }));
  const naoVantajosos = analises.filter((x) => !x.a.vantajoso);
  const comInativo = analises.filter((x) => x.a.servicosInativos.length);
  const maiorEconomia = [...analises].sort((x, y) => y.a.economiaCentavos - x.a.economiaCentavos)[0];

  const pendencias: Pend[] = [
    { ok: !!empresa.whatsapp, texto: empresa.whatsapp ? "WhatsApp oficial configurado" : "WhatsApp oficial não informado", href: "/comercial/configuracoes", acao: "Configurar" },
    { ok: !!empresa.instagram, texto: empresa.instagram ? `Instagram: ${empresa.instagram}` : "Instagram da agência não informado", href: "/comercial/configuracoes", acao: "Informar" },
    { ok: !!empresa.endereco, texto: empresa.endereco ? "Endereço informado" : "Endereço não informado (opcional)", href: "/comercial/configuracoes", acao: "Informar" },
    { ok: portfolio > 0, texto: portfolio > 0 ? `${portfolio} item(ns) de portfólio` : "Nenhum trabalho real vinculado aos serviços ainda", href: "/comercial/servicos", acao: "Ver serviços" },
    { ok: naoVantajosos.length === 0, texto: naoVantajosos.length ? `${naoVantajosos.length} pacote(s) sem economia após mudança de preço` : "Todos os pacotes estão vantajosos", href: "/comercial/pacotes", acao: "Revisar" },
    { ok: comInativo.length === 0, texto: comInativo.length ? `${comInativo.length} pacote(s) usam serviço desativado` : "Nenhum pacote com serviço desativado", href: "/comercial/pacotes", acao: "Revisar" },
  ];

  if (carregando) return <div className="com-carregando"><div /><div /><div /></div>;

  return (
    <div>
      {erro && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erro}</div></div>}

      <div className="com-kpis">
        <div className="com-kpi"><div className="k"><Icone nome="etiqueta" />Serviços ativos</div><div className="v">{ativos.length}</div><div className="s">{noCatalogo.length} no catálogo público</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="pacote" />Pacotes ativos</div><div className="v">{pacAtivos.length}</div><div className="s">{pacAtivos.filter((p) => p.publico).length} no catálogo público</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="sacola" />Sob orçamento</div><div className="v">{sobOrcamento.length}</div><div className="s">Valor definido em cada proposta</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="estrela" />Maior economia</div><div className="v" style={{ fontSize: "1.25rem", paddingTop: ".35rem" }}>{maiorEconomia ? maiorEconomia.p.nome : "—"}</div><div className="s">{maiorEconomia ? `${maiorEconomia.a.economiaPct.toLocaleString("pt-BR")}% de economia` : "Sem pacotes ainda"}</div></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1rem" }}>
        <div className="com-painel">
          <h2>O que falta configurar</h2>
          <div className="sub">Pontos que deixam o catálogo e as propostas completos.</div>
          {pendencias.map((p, i) => (
            <div key={i} className="com-pend">
              <Icone nome={p.ok ? "check" : "alerta"} className={`ic${p.ok ? " ok" : ""}`} />
              <span style={{ color: p.ok ? "#71717a" : undefined }}>{p.texto}</span>
              {!p.ok && <Link href={p.href} className="com-btn borda mini">{p.acao}</Link>}
            </div>
          ))}
        </div>
        <div className="com-painel">
          <h2>Indicadores de vendas</h2>
          <div className="sub">Orçamentos criados, enviados, aprovados, ticket médio e conversão.</div>
          <div className="com-vazio" style={{ padding: "1.5rem .5rem" }}>
            <Icone nome="grafico" />
            {qtdOrc === 0 ? <><b>Ainda sem orçamentos</b>Os números aparecem aqui assim que os primeiros orçamentos forem criados ou solicitados pelo catálogo.</>
              : <><b>{qtdOrc} orçamento{qtdOrc > 1 ? "s" : ""} registrado{qtdOrc > 1 ? "s" : ""}</b>O painel completo de conversão e ticket médio chega na etapa de relatórios. <div style={{ marginTop: ".8rem" }}><Link href="/comercial/orcamentos" className="com-btn borda mini">Ver orçamentos</Link></div></>}
          </div>
        </div>
      </div>
    </div>
  );
}
