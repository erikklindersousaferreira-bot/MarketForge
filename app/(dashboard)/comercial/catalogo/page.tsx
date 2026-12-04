"use client";

// app/(dashboard)/comercial/catalogo/page.tsx — Link do catálogo, pré-visualização, números e portfólio
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Pacote, Servico } from "@/lib/comercial";
import { Gaveta, Icone, UploadImagem, useToast } from "@/components/comercial/ui";

type Port = { id: string; titulo: string; tipo: "imagem" | "video" | "link"; url: string; capa_url: string | null; servico_id: string | null; pacote_id: string | null; ordem: number; publico: boolean };
type FormP = { id: string | null; titulo: string; tipo: Port["tipo"]; url: string; capa_url: string | null; vinculo: string; publico: boolean };

export default function CatalogoAdminPage() {
  const [origem, setOrigem] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [stats, setStats] = useState({ visitas: 0, adicionados: 0, solicitacoes: 0 });
  const [port, setPort] = useState<Port[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [form, setForm] = useState<FormP | null>(null);
  const [salvando, setSalvando] = useState(false);
  const { mostrar, Toast } = useToast();

  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - 30 * 86400_000).toISOString();
    const conta = (tipo: string) => supabase.from("com_acessos").select("id", { count: "exact", head: true }).eq("tipo", tipo).gte("criado_em", desde);
    const [cfg, v, a, s, p, sv, pc] = await Promise.all([
      supabase.from("com_config").select("valor").eq("chave", "catalogo").single(),
      conta("catalogo_visita"), conta("item_adicionado"), conta("solicitacao"),
      supabase.from("com_portfolio").select("*").order("ordem"),
      supabase.from("com_servicos").select("id, nome, categoria_id, ativo, arquivado_em").order("nome"),
      supabase.from("com_pacotes").select("id, nome, ativo, arquivado_em").order("nome"),
    ]);
    setAtivo((cfg.data as { valor?: { ativo?: boolean } } | null)?.valor?.ativo !== false);
    setStats({ visitas: v.count ?? 0, adicionados: a.count ?? 0, solicitacoes: s.count ?? 0 });
    setPort((p.data ?? []) as Port[]);
    setServicos(((sv.data ?? []) as Servico[]).filter((x) => !x.arquivado_em));
    setPacotes(((pc.data ?? []) as Pacote[]).filter((x) => !x.arquivado_em));
  }, []);
  useEffect(() => { setOrigem(window.location.origin); carregar(); }, [carregar]);

  const link = `${origem}/catalogo`;
  const nomeVinculo = useMemo(() => {
    const m = new Map<string, string>();
    servicos.forEach((s) => m.set(`s:${s.id}`, s.nome));
    pacotes.forEach((p) => m.set(`p:${p.id}`, `Pacote: ${p.nome}`));
    return m;
  }, [servicos, pacotes]);

  async function copiar(t: string) {
    try { await navigator.clipboard.writeText(t); mostrar("Link copiado."); } catch { mostrar("Não deu para copiar. Selecione o link e copie.", true); }
  }

  async function salvar() {
    if (!form) return;
    if (!form.titulo.trim()) return mostrar("Dê um título ao trabalho.", true);
    if (!form.url.trim()) return mostrar(form.tipo === "imagem" ? "Envie a imagem." : "Cole o link do vídeo ou do projeto.", true);
    if (form.tipo !== "imagem" && !/^https?:\/\//i.test(form.url.trim())) return mostrar("O link precisa começar com https://", true);
    if (!form.vinculo) return mostrar("Escolha o serviço ou pacote deste trabalho.", true);
    setSalvando(true);
    const [t, id] = form.vinculo.split(":");
    const dados = { titulo: form.titulo.trim(), tipo: form.tipo, url: form.url.trim(), capa_url: form.capa_url, servico_id: t === "s" ? id : null, pacote_id: t === "p" ? id : null, publico: form.publico };
    const r = form.id ? await supabase.from("com_portfolio").update(dados).eq("id", form.id) : await supabase.from("com_portfolio").insert({ ...dados, ordem: port.length * 10 + 10 });
    setSalvando(false);
    if (r.error) return mostrar(r.error.message, true);
    setForm(null); mostrar("Portfólio atualizado."); carregar();
  }
  async function excluir(p: Port) {
    if (!confirm(`Remover "${p.titulo}" do portfólio?`)) return;
    const { error } = await supabase.from("com_portfolio").delete().eq("id", p.id);
    if (error) return mostrar(error.message, true);
    setPort((l) => l.filter((x) => x.id !== p.id)); mostrar("Removido.");
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div className="com-painel" style={{ display: "grid", gap: ".9rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <h2>Link do catálogo</h2>
            <div className="sub" style={{ marginBottom: 0 }}>Mande pelo WhatsApp, coloque na bio do Instagram ou em anúncios. Para medir a origem, use parâmetros como <code>?utm_source=instagram</code>.</div>
          </div>
          <span className={`com-tag ${ativo ? "verde" : "verm"}`}>{ativo ? "No ar" : "Desligado"}</span>
        </div>
        <div className="com-editavel-linha">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="com-btn preto" onClick={() => copiar(link)}><Icone nome="duplicar" />Copiar</button>
        </div>
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
          <a className="com-btn lj" href="/catalogo?previa=1" target="_blank" rel="noopener noreferrer"><Icone nome="olho" />Pré-visualizar</a>
          <a className="com-btn preto" href="/api/catalogo/pdf?previa=1" target="_blank" rel="noopener noreferrer"><Icone nome="documento" />PDF do catálogo</a>
          <button className="com-btn borda" onClick={() => copiar(`${link}?utm_source=instagram&utm_medium=bio`)}>Copiar link para a bio</button>
          <button className="com-btn borda" onClick={() => copiar(`${link}?utm_source=whatsapp`)}>Copiar link para o WhatsApp</button>
          <Link className="com-btn borda" href="/comercial/configuracoes"><Icone nome="config" />Textos, capa e ligar/desligar</Link>
        </div>
      </div>

      <div className="com-kpis" style={{ marginBottom: 0 }}>
        <div className="com-kpi"><div className="k"><Icone nome="olho" />Visitas</div><div className="v">{stats.visitas}</div><div className="s">últimos 30 dias</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="sacola" />Itens adicionados</div><div className="v">{stats.adicionados}</div><div className="s">últimos 30 dias</div></div>
        <div className="com-kpi"><div className="k"><Icone nome="caixa" />Solicitações</div><div className="v">{stats.solicitacoes}</div><div className="s"><Link href="/comercial/solicitacoes" style={{ color: "var(--com-lj)", fontWeight: 700 }}>Ver solicitações</Link></div></div>
      </div>

      <div className="com-painel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "flex-start", flexWrap: "wrap" }}>
          <div><h2>Portfólio</h2><div className="sub">Trabalhos reais ligados a cada serviço ou pacote. Aparecem nos detalhes do catálogo.</div></div>
          <button className="com-btn lj" onClick={() => setForm({ id: null, titulo: "", tipo: "imagem", url: "", capa_url: null, vinculo: "", publico: true })}><Icone nome="mais" />Adicionar trabalho</button>
        </div>
        {port.length === 0 ? (
          <div className="com-vazio"><Icone nome="imagem" /><b>Nenhum trabalho ainda</b>Adicione fotos, vídeos (link do YouTube, Instagram ou Drive) e projetos entregues. Use só trabalhos reais da MarketForge.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: ".75rem" }}>
            {port.map((p) => (
              <div key={p.id} style={{ border: "1px solid var(--com-linha)", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
                <div style={{ aspectRatio: "4 / 3", background: p.capa_url || p.tipo === "imagem" ? `#f4f4f5 url('${p.capa_url || p.url}') center/cover` : "#101010", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: "1.8rem" }}>
                  {!(p.capa_url || p.tipo === "imagem") && <Icone nome={p.tipo === "video" ? "play" : "link"} />}
                </div>
                <div style={{ padding: ".65rem .75rem", display: "grid", gap: ".25rem" }}>
                  <b style={{ fontSize: ".86rem" }}>{p.titulo}</b>
                  <span style={{ fontSize: ".74rem", color: "#71717a" }}>{nomeVinculo.get(p.servico_id ? `s:${p.servico_id}` : `p:${p.pacote_id}`) ?? "—"}{!p.publico ? " · oculto" : ""}</span>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button className="com-icone-btn" title="Editar" onClick={() => setForm({ id: p.id, titulo: p.titulo, tipo: p.tipo, url: p.url, capa_url: p.capa_url, vinculo: p.servico_id ? `s:${p.servico_id}` : `p:${p.pacote_id}`, publico: p.publico })}><Icone nome="editar" /></button>
                    <button className="com-icone-btn perigo" title="Remover" onClick={() => excluir(p)}><Icone nome="lixeira" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Gaveta aberto={!!form} onFechar={() => setForm(null)} subtitulo="Portfólio" titulo={form?.titulo || "Novo trabalho"}
        rodape={<><span /><div style={{ display: "flex", gap: ".5rem" }}><button className="com-btn borda" onClick={() => setForm(null)}>Cancelar</button><button className="com-btn lj" onClick={salvar} disabled={salvando}><Icone nome="check" />{salvando ? "Salvando..." : "Salvar"}</button></div></>}>
        {form && (
          <div className="com-secao">
            <div className="com-campo"><label>Título</label><input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ex.: Fachada da Loja Bela vista de cima" /></div>
            <div className="com-campo"><label>Tipo</label>
              <div className="com-segmento">
                {(["imagem", "video", "link"] as const).map((t) => <button key={t} type="button" className={form.tipo === t ? "on" : ""} onClick={() => setForm({ ...form, tipo: t, url: "" })}>{t === "imagem" ? "Foto" : t === "video" ? "Vídeo (link)" : "Projeto (link)"}</button>)}
              </div>
            </div>
            {form.tipo === "imagem" ? (
              <div className="com-campo"><label>Foto</label><UploadImagem url={form.url || null} pasta="comercial/portfolio" onChange={(u) => setForm({ ...form, url: u ?? "" })} /></div>
            ) : <>
              <div className="com-campo"><label>Link</label><input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://..." /></div>
              <div className="com-campo"><label>Capa <span className="dica">(opcional)</span></label><UploadImagem url={form.capa_url} pasta="comercial/portfolio" onChange={(u) => setForm({ ...form, capa_url: u })} /></div>
            </>}
            <div className="com-campo"><label>Serviço ou pacote</label>
              <select value={form.vinculo} onChange={(e) => setForm({ ...form, vinculo: e.target.value })}>
                <option value="">Escolha...</option>
                <optgroup label="Serviços">{servicos.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.nome}</option>)}</optgroup>
                <optgroup label="Pacotes">{pacotes.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.nome}</option>)}</optgroup>
              </select>
            </div>
            <label style={{ display: "flex", gap: ".5rem", fontSize: ".86rem", fontWeight: 600 }}><input type="checkbox" checked={form.publico} onChange={(e) => setForm({ ...form, publico: e.target.checked })} />Mostrar no catálogo público</label>
          </div>
        )}
      </Gaveta>
      <Toast />
    </div>
  );
}
