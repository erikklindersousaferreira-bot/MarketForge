"use client";

// app/(dashboard)/comercial/configuracoes/page.tsx — Dados da empresa, catálogo, pagamento, taxas, condições e categorias
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  type Categoria, type ConfigCatalogo, type ConfigEmpresa, type ConfigPagamento, type ConfigTaxas,
  NOMES_ICONES, paraCampo, paraCentavos, slugify,
} from "@/lib/comercial";
import { CampoDinheiro, Chave, Icone, UploadImagem, useToast } from "@/components/comercial/ui";

const EMPRESA0: ConfigEmpresa = { nome: "", cnpj: "", email: "", whatsapp: "", whatsapp_texto: "", instagram: "", endereco: "", cidade: "" };
const CATALOGO0: ConfigCatalogo = { ativo: true, mostrar_precos: true, titulo: "", texto: "", capa_url: "" };
const PAGAMENTO0: ConfigPagamento = { entrada_pct: 50, texto: "", validade_dias: 15 };
const TAXAS0: ConfigTaxas = { alteracao_extra_centavos: 0, urgencia_pct: 0, cancelamento_mesmo_dia_centavos: 0 };

export default function ConfiguracoesComerciaisPage() {
  const [ehAdmin, setEhAdmin] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [empresa, setEmpresa] = useState<ConfigEmpresa>(EMPRESA0);
  const [catalogo, setCatalogo] = useState<ConfigCatalogo>(CATALOGO0);
  const [pagamento, setPagamento] = useState<ConfigPagamento>(PAGAMENTO0);
  const [taxas, setTaxas] = useState({ alteracao: "", urgencia: "", cancelamento: "" });
  const [condicoes, setCondicoes] = useState<string[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [novaCat, setNovaCat] = useState("");
  const [iconeAberto, setIconeAberto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<string | null>(null);
  const { mostrar, Toast } = useToast();

  const carregar = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: u } = await supabase.from("usuarios").select("papel").eq("id", user.id).single();
      setEhAdmin((u as { papel?: string } | null)?.papel === "admin");
    }
    const [cfg, cats] = await Promise.all([
      supabase.from("com_config").select("chave, valor"),
      supabase.from("com_categorias").select("*").order("ordem"),
    ]);
    if (cfg.error) setErroCarga(cfg.error.message.includes("does not exist") ? "As tabelas do comercial ainda não existem. Rode o arquivo etapa21-comercial.sql no Supabase." : cfg.error.message);
    const m = new Map(((cfg.data ?? []) as { chave: string; valor: unknown }[]).map((r) => [r.chave, r.valor]));
    setEmpresa({ ...EMPRESA0, ...(m.get("empresa") as ConfigEmpresa | undefined) });
    setCatalogo({ ...CATALOGO0, ...(m.get("catalogo") as ConfigCatalogo | undefined) });
    setPagamento({ ...PAGAMENTO0, ...(m.get("pagamento") as ConfigPagamento | undefined) });
    const t = { ...TAXAS0, ...(m.get("taxas") as ConfigTaxas | undefined) };
    setTaxas({ alteracao: paraCampo(t.alteracao_extra_centavos), urgencia: String(t.urgencia_pct ?? ""), cancelamento: paraCampo(t.cancelamento_mesmo_dia_centavos) });
    setCondicoes(((m.get("condicoes") as string[] | undefined) ?? []).slice());
    setCategorias((cats.data ?? []) as Categoria[]);
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function gravar(chave: string, valor: unknown, rotulo: string) {
    setSalvando(chave);
    const { error } = await supabase.from("com_config").upsert({ chave, valor, atualizado_em: new Date().toISOString() });
    setSalvando(null);
    if (error) return mostrar(error.message.includes("row-level") ? "Só administradores podem alterar as configurações." : error.message, true);
    mostrar(`${rotulo} salvo.`);
  }

  function salvarEmpresa() {
    const numero = empresa.whatsapp.replace(/\D/g, "");
    if (numero && (numero.length < 12 || numero.length > 13)) return mostrar("WhatsApp: use 55 + DDD + número, só dígitos. Ex.: 5594991187661", true);
    gravar("empresa", { ...empresa, whatsapp: numero, instagram: empresa.instagram.trim().replace(/^@?/, empresa.instagram.trim() ? "@" : "") }, "Dados da empresa");
  }
  function salvarPagamento() {
    const pct = Number(pagamento.entrada_pct), dias = Number(pagamento.validade_dias);
    if (!(pct >= 0 && pct <= 100)) return mostrar("Entrada precisa estar entre 0% e 100%.", true);
    if (!(dias >= 1 && dias <= 365)) return mostrar("Validade entre 1 e 365 dias.", true);
    gravar("pagamento", { ...pagamento, entrada_pct: pct, validade_dias: dias }, "Pagamento");
  }
  function salvarTaxas() {
    const urg = Number(taxas.urgencia || 0);
    if (!(urg >= 0 && urg <= 300)) return mostrar("Taxa de urgência inválida.", true);
    gravar("taxas", {
      alteracao_extra_centavos: paraCentavos(taxas.alteracao) ?? 0, urgencia_pct: urg,
      cancelamento_mesmo_dia_centavos: paraCentavos(taxas.cancelamento) ?? 0,
    }, "Taxas");
  }

  /* categorias */
  async function salvarCategoria(c: Categoria, dados: Partial<Categoria>) {
    const { error } = await supabase.from("com_categorias").update(dados).eq("id", c.id);
    if (error) return mostrar(error.message, true);
    setCategorias((l) => l.map((x) => (x.id === c.id ? { ...x, ...dados } : x)));
  }
  async function moverCategoria(idx: number, dir: -1 | 1) {
    const j = idx + dir; if (j < 0 || j >= categorias.length) return;
    const l = [...categorias]; [l[idx], l[j]] = [l[j], l[idx]];
    const novas = l.map((c, k) => ({ ...c, ordem: (k + 1) * 10 }));
    setCategorias(novas);
    const r = await Promise.all(novas.map((c) => supabase.from("com_categorias").update({ ordem: c.ordem }).eq("id", c.id)));
    if (r.some((x) => x.error)) { mostrar("Não foi possível salvar a ordem.", true); carregar(); }
  }
  async function criarCategoria() {
    const nome = novaCat.trim(); if (!nome) return;
    const { data, error } = await supabase.from("com_categorias").insert({
      nome, slug: `${slugify(nome)}-${Date.now().toString(36).slice(-4)}`, icone: "grid", ordem: (categorias.length + 1) * 10,
    }).select("*").single();
    if (error) return mostrar(error.message, true);
    setCategorias((l) => [...l, data as Categoria]); setNovaCat(""); mostrar("Categoria criada.");
  }

  const bloqueado = !ehAdmin;
  if (carregando) return <div className="com-carregando"><div /><div /><div /></div>;

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {erroCarga && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erroCarga}</div></div>}
      {bloqueado && <div className="com-aviso info" style={{ margin: 0 }}><Icone nome="info" /><div>Você pode consultar, mas só administradores alteram estas configurações.</div></div>}

      <div className="com-secao">
        <h3><Icone nome="predio" />Dados da empresa</h3>
        <div className="com-campos">
          <div className="com-campo"><label>Nome</label><input value={empresa.nome} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, nome: e.target.value })} /></div>
          <div className="com-campo"><label>CNPJ</label><input value={empresa.cnpj} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, cnpj: e.target.value })} /></div>
          <div className="com-campo"><label>WhatsApp oficial <span className="dica">(55 + DDD + número)</span></label><input inputMode="numeric" value={empresa.whatsapp} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, whatsapp: e.target.value.replace(/\D/g, "") })} placeholder="5594991187661" /></div>
          <div className="com-campo"><label>WhatsApp como aparece</label><input value={empresa.whatsapp_texto} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, whatsapp_texto: e.target.value })} placeholder="(94) 99118-7661" /></div>
          <div className="com-campo"><label>E-mail</label><input type="email" value={empresa.email} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, email: e.target.value })} /></div>
          <div className="com-campo"><label>Instagram</label><input value={empresa.instagram} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, instagram: e.target.value })} placeholder="@suaagencia" /></div>
          <div className="com-campo"><label>Cidade</label><input value={empresa.cidade} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, cidade: e.target.value })} /></div>
          <div className="com-campo"><label>Endereço <span className="dica">(opcional)</span></label><input value={empresa.endereco} disabled={bloqueado} onChange={(e) => setEmpresa({ ...empresa, endereco: e.target.value })} /></div>
        </div>
        {!bloqueado && <div><button className="com-btn preto" onClick={salvarEmpresa} disabled={salvando === "empresa"}><Icone nome="check" />Salvar dados</button></div>}
      </div>

      <div className="com-secao">
        <h3><Icone nome="vitrine" />Catálogo público</h3>
        <div className="com-chaves">
          <Chave ligado={catalogo.ativo} disabled={bloqueado} onChange={(v) => setCatalogo({ ...catalogo, ativo: v })} titulo="Catálogo no ar" texto="Desligado, o link mostra um aviso" />
          <Chave ligado={catalogo.mostrar_precos} disabled={bloqueado} onChange={(v) => setCatalogo({ ...catalogo, mostrar_precos: v })} titulo="Mostrar preços" texto="Sem preços, vira pedido de orçamento" />
        </div>
        <div className="com-campos">
          <div className="com-campo cheio"><label>Título principal</label><input value={catalogo.titulo} disabled={bloqueado} onChange={(e) => setCatalogo({ ...catalogo, titulo: e.target.value })} /></div>
          <div className="com-campo cheio"><label>Texto de apresentação</label><textarea value={catalogo.texto} disabled={bloqueado} onChange={(e) => setCatalogo({ ...catalogo, texto: e.target.value })} /></div>
          <div className="com-campo cheio"><label>Imagem de capa <span className="dica">(opcional; sem imagem usa a arte de curvas de nível)</span></label>
            {bloqueado ? <span className="dica">{catalogo.capa_url ? "Imagem definida." : "Sem imagem."}</span>
              : <UploadImagem url={catalogo.capa_url || null} pasta="comercial/capa" onChange={(u) => setCatalogo({ ...catalogo, capa_url: u ?? "" })} />}
          </div>
        </div>
        {!bloqueado && <div><button className="com-btn preto" onClick={() => gravar("catalogo", catalogo, "Catálogo")} disabled={salvando === "catalogo"}><Icone nome="check" />Salvar catálogo</button></div>}
      </div>

      <div className="com-campos" style={{ gap: "1rem" }}>
        <div className="com-secao">
          <h3><Icone nome="sacola" />Pagamento e validade</h3>
          <div className="com-campos">
            <div className="com-campo"><label>Entrada (%)</label><input inputMode="numeric" value={String(pagamento.entrada_pct)} disabled={bloqueado} onChange={(e) => setPagamento({ ...pagamento, entrada_pct: Number(e.target.value.replace(/\D/g, "") || 0) })} /></div>
            <div className="com-campo"><label>Validade (dias)</label><input inputMode="numeric" value={String(pagamento.validade_dias)} disabled={bloqueado} onChange={(e) => setPagamento({ ...pagamento, validade_dias: Number(e.target.value.replace(/\D/g, "") || 0) })} /></div>
            <div className="com-campo cheio"><label>Condição de pagamento</label><input value={pagamento.texto} disabled={bloqueado} onChange={(e) => setPagamento({ ...pagamento, texto: e.target.value })} /></div>
          </div>
          {!bloqueado && <div><button className="com-btn preto" onClick={salvarPagamento} disabled={salvando === "pagamento"}><Icone nome="check" />Salvar</button></div>}
        </div>
        <div className="com-secao">
          <h3><Icone nome="etiqueta" />Taxas comerciais</h3>
          <div className="com-campos">
            <div className="com-campo"><label>Alteração adicional</label><CampoDinheiro valor={taxas.alteracao} disabled={bloqueado} onChange={(v) => setTaxas({ ...taxas, alteracao: v })} /></div>
            <div className="com-campo"><label>Urgência (%)</label><input inputMode="numeric" value={taxas.urgencia} disabled={bloqueado} onChange={(e) => setTaxas({ ...taxas, urgencia: e.target.value.replace(/\D/g, "") })} /></div>
            <div className="com-campo cheio"><label>Cancelamento no mesmo dia</label><CampoDinheiro valor={taxas.cancelamento} disabled={bloqueado} onChange={(v) => setTaxas({ ...taxas, cancelamento: v })} /></div>
          </div>
          {!bloqueado && <div><button className="com-btn preto" onClick={salvarTaxas} disabled={salvando === "taxas"}><Icone nome="check" />Salvar</button></div>}
        </div>
      </div>

      <div className="com-secao">
        <h3><Icone nome="documento" />Condições comerciais padrão</h3>
        <p style={{ fontSize: ".82rem", color: "#71717a", marginTop: "-.4rem" }}>Aparecem nas propostas e no catálogo. Cada linha é uma condição.</p>
        <div className="com-editavel">
          {condicoes.map((c, i) => (
            <div key={i} className="com-editavel-linha">
              <input value={c} disabled={bloqueado} onChange={(e) => setCondicoes((l) => l.map((x, k) => (k === i ? e.target.value : x)))} />
              {!bloqueado && <button className="com-icone-btn perigo" title="Remover" onClick={() => setCondicoes((l) => l.filter((_, k) => k !== i))}><Icone nome="lixeira" /></button>}
            </div>
          ))}
        </div>
        {!bloqueado && <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
          <button className="com-btn borda mini" onClick={() => setCondicoes((l) => [...l, ""])}><Icone nome="mais" />Adicionar condição</button>
          <button className="com-btn preto" onClick={() => gravar("condicoes", condicoes.map((c) => c.trim()).filter(Boolean), "Condições")} disabled={salvando === "condicoes"}><Icone nome="check" />Salvar condições</button>
        </div>}
      </div>

      <div className="com-secao">
        <h3><Icone nome="grid" />Categorias do catálogo</h3>
        <p style={{ fontSize: ".82rem", color: "#71717a", marginTop: "-.4rem" }}>A ordem aqui é a ordem das abas no catálogo público. Alterações em nome e ícone são salvas ao sair do campo.</p>
        <div>
          {categorias.map((c, i) => (
            <div key={c.id}>
              <div className="com-cat-linha">
                <button className="com-tile" style={{ width: 40, height: 40, border: 0, cursor: bloqueado ? "default" : "pointer" }} onClick={() => !bloqueado && setIconeAberto(iconeAberto === c.id ? null : c.id)} title="Trocar ícone"><Icone nome={c.icone} /></button>
                <div className="com-editavel-linha" style={{ gridTemplateColumns: "1fr" }}>
                  <input defaultValue={c.nome} disabled={bloqueado} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.nome) salvarCategoria(c, { nome: v }).then(() => mostrar("Categoria renomeada.")); }} />
                </div>
                <div style={{ display: "flex", alignItems: "center" }}>
                  {!bloqueado && <>
                    <button className="com-icone-btn" disabled={i === 0} onClick={() => moverCategoria(i, -1)} title="Subir"><Icone nome="cima" /></button>
                    <button className="com-icone-btn" disabled={i === categorias.length - 1} onClick={() => moverCategoria(i, 1)} title="Descer"><Icone nome="baixo" /></button>
                    <button className="com-icone-btn" title={c.ativo ? "Ocultar do catálogo" : "Mostrar no catálogo"} onClick={() => salvarCategoria(c, { ativo: !c.ativo }).then(() => mostrar(c.ativo ? "Categoria oculta." : "Categoria visível."))}><Icone nome={c.ativo ? "olho" : "olhoFechado"} /></button>
                  </>}
                </div>
              </div>
              {iconeAberto === c.id && (
                <div className="com-icones" style={{ padding: ".25rem 0 .75rem" }}>
                  {NOMES_ICONES.map((n) => <button key={n} className={c.icone === n ? "on" : ""} onClick={() => { salvarCategoria(c, { icone: n }); setIconeAberto(null); }}><Icone nome={n} /></button>)}
                </div>
              )}
            </div>
          ))}
        </div>
        {!bloqueado && <div className="com-editavel-linha">
          <input value={novaCat} onChange={(e) => setNovaCat(e.target.value)} placeholder="Nova categoria" onKeyDown={(e) => e.key === "Enter" && criarCategoria()} />
          <button className="com-btn borda mini" onClick={criarCategoria}><Icone nome="mais" />Criar</button>
        </div>}
      </div>
      <Toast />
    </div>
  );
}
