"use client";

// app/(dashboard)/comercial/servicos/page.tsx — Cadastro de serviços avulsos
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  type Categoria, type Servico, type TipoPreco, NOMES_ICONES, ROTULO_TIPO_PRECO,
  paraCampo, paraCentavos, rotuloPreco, slugify,
} from "@/lib/comercial";
import { CampoDinheiro, Chave, Gaveta, Icone, UploadImagem, linhasParaTexto, textoParaLinhas, useToast } from "@/components/comercial/ui";

type Filtro = "ativos" | "inativos" | "arquivados";

type Form = {
  id: string | null;
  nome: string; categoria_id: string; subcategoria: string;
  descricao_curta: string; descricao: string;
  tipo_preco: TipoPreco; preco: string; unidade: string; qtd_min: string; qtd_max: string;
  prazo: string; entregaveis: string; beneficios: string; condicoes: string; observacoes: string;
  icone: string; imagem_url: string | null;
  ativo: boolean; publico: boolean; destaque: boolean; aceita_desconto: boolean;
};

const VAZIO: Form = {
  id: null, nome: "", categoria_id: "", subcategoria: "", descricao_curta: "", descricao: "",
  tipo_preco: "fixo", preco: "", unidade: "unidade", qtd_min: "1", qtd_max: "",
  prazo: "", entregaveis: "", beneficios: "", condicoes: "", observacoes: "",
  icone: "estrela", imagem_url: null, ativo: true, publico: true, destaque: false, aceita_desconto: true,
};

function paraForm(s: Servico): Form {
  return {
    id: s.id, nome: s.nome, categoria_id: s.categoria_id ?? "", subcategoria: s.subcategoria ?? "",
    descricao_curta: s.descricao_curta ?? "", descricao: s.descricao ?? "",
    tipo_preco: s.tipo_preco, preco: paraCampo(s.preco_centavos), unidade: s.unidade,
    qtd_min: String(s.qtd_min ?? 1), qtd_max: s.qtd_max ? String(s.qtd_max) : "",
    prazo: s.prazo ?? "", entregaveis: linhasParaTexto(s.entregaveis), beneficios: linhasParaTexto(s.beneficios),
    condicoes: linhasParaTexto(s.condicoes), observacoes: s.observacoes ?? "",
    icone: s.icone, imagem_url: s.imagem_url, ativo: s.ativo, publico: s.publico, destaque: s.destaque, aceita_desconto: s.aceita_desconto,
  };
}

export default function ServicosPage() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [usoEmPacotes, setUsoEmPacotes] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState<string>("todas");
  const [filtro, setFiltro] = useState<Filtro>("ativos");
  const [form, setForm] = useState<Form | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const { mostrar, Toast } = useToast();

  const carregar = useCallback(async () => {
    setErroCarga("");
    const [c, s, pi] = await Promise.all([
      supabase.from("com_categorias").select("*").order("ordem"),
      supabase.from("com_servicos").select("*").order("ordem"),
      supabase.from("com_pacote_itens").select("servico_id"),
    ]);
    if (c.error || s.error) {
      setErroCarga((c.error || s.error)!.message.includes("does not exist")
        ? "As tabelas do comercial ainda não existem. Rode o arquivo etapa21-comercial.sql no Supabase."
        : (c.error || s.error)!.message);
    }
    setCategorias((c.data ?? []) as Categoria[]);
    setServicos((s.data ?? []) as Servico[]);
    const uso: Record<string, number> = {};
    for (const r of (pi.data ?? []) as { servico_id: string | null }[]) if (r.servico_id) uso[r.servico_id] = (uso[r.servico_id] ?? 0) + 1;
    setUsoEmPacotes(uso);
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const nomeCat = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return servicos.filter((s) => {
      if (filtro === "arquivados" ? !s.arquivado_em : s.arquivado_em) return false;
      if (filtro === "ativos" && !s.ativo) return false;
      if (filtro === "inativos" && s.ativo) return false;
      if (cat !== "todas" && s.categoria_id !== cat) return false;
      if (q && !`${s.nome} ${s.descricao_curta ?? ""} ${s.subcategoria ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [servicos, busca, cat, filtro]);

  const grupos = useMemo(() => {
    const ordemCats = [...categorias].sort((a, b) => a.ordem - b.ordem);
    const g = ordemCats.map((c) => ({ cat: c, itens: visiveis.filter((s) => s.categoria_id === c.id).sort((a, b) => a.ordem - b.ordem) }));
    const sem = visiveis.filter((s) => !s.categoria_id || !nomeCat.has(s.categoria_id));
    if (sem.length) g.push({ cat: { id: "sem", slug: "sem", nome: "Sem categoria", descricao: null, icone: "grid", ordem: 999, ativo: true }, itens: sem });
    return g.filter((x) => x.itens.length);
  }, [categorias, visiveis, nomeCat]);

  const contagem = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of servicos) if (!s.arquivado_em && s.ativo && s.categoria_id) m[s.categoria_id] = (m[s.categoria_id] ?? 0) + 1;
    return m;
  }, [servicos]);

  /* ações */
  async function atualizar(id: string, dados: Partial<Servico>, ok: string) {
    const { error } = await supabase.from("com_servicos").update(dados).eq("id", id);
    if (error) return mostrar(error.message, true);
    setServicos((l) => l.map((s) => (s.id === id ? { ...s, ...dados } : s)));
    mostrar(ok);
  }

  async function mover(s: Servico, dir: -1 | 1) {
    const irmaos = servicos.filter((x) => x.categoria_id === s.categoria_id && !x.arquivado_em).sort((a, b) => a.ordem - b.ordem);
    const i = irmaos.findIndex((x) => x.id === s.id);
    const j = i + dir;
    if (j < 0 || j >= irmaos.length) return;
    const reordenado = [...irmaos];
    [reordenado[i], reordenado[j]] = [reordenado[j], reordenado[i]];
    const novas = reordenado.map((x, k) => ({ id: x.id, ordem: (k + 1) * 10 }));
    setServicos((l) => l.map((x) => { const n = novas.find((y) => y.id === x.id); return n ? { ...x, ordem: n.ordem } : x; }));
    const resultados = await Promise.all(novas.map((n) => supabase.from("com_servicos").update({ ordem: n.ordem }).eq("id", n.id)));
    if (resultados.some((r) => r.error)) { mostrar("Não foi possível salvar a nova ordem.", true); carregar(); }
  }

  async function duplicar(s: Servico) {
    const { id: _id, arquivado_em: _a, ...resto } = s;
    void _id; void _a;
    const novo = { ...resto, nome: `${s.nome} (cópia)`, slug: `${s.slug}-copia-${Date.now().toString(36)}`, ativo: false, destaque: false, ordem: s.ordem + 1 };
    delete (novo as Partial<Servico> & { criado_em?: string; atualizado_em?: string }).criado_em;
    delete (novo as Partial<Servico> & { criado_em?: string; atualizado_em?: string }).atualizado_em;
    const { data, error } = await supabase.from("com_servicos").insert(novo).select("*").single();
    if (error) return mostrar(error.message, true);
    setServicos((l) => [...l, data as Servico]);
    setFiltro("inativos");
    mostrar("Cópia criada como inativa. Revise e ative quando quiser.");
  }

  function validar(f: Form) {
    const e: Record<string, string> = {};
    if (!f.nome.trim()) e.nome = "Informe o nome do serviço.";
    if (!f.categoria_id) e.categoria_id = "Escolha uma categoria.";
    if (f.tipo_preco !== "sob_orcamento") {
      const c = paraCentavos(f.preco);
      if (c == null || c <= 0) e.preco = "Informe um preço maior que zero.";
    }
    const min = Number(f.qtd_min || 1), max = f.qtd_max ? Number(f.qtd_max) : null;
    if (!Number.isInteger(min) || min < 1) e.qtd_min = "Mínimo 1.";
    if (max != null && (!Number.isInteger(max) || max < min)) e.qtd_max = "Precisa ser maior ou igual ao mínimo.";
    return e;
  }

  async function salvar() {
    if (!form) return;
    const e = validar(form);
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    const dados = {
      nome: form.nome.trim(), categoria_id: form.categoria_id, subcategoria: form.subcategoria.trim() || null,
      descricao_curta: form.descricao_curta.trim() || null, descricao: form.descricao.trim() || null,
      tipo_preco: form.tipo_preco, preco_centavos: form.tipo_preco === "sob_orcamento" ? null : paraCentavos(form.preco),
      unidade: form.unidade.trim() || "unidade", qtd_min: Number(form.qtd_min || 1), qtd_max: form.qtd_max ? Number(form.qtd_max) : null,
      prazo: form.prazo.trim() || null, entregaveis: textoParaLinhas(form.entregaveis), beneficios: textoParaLinhas(form.beneficios),
      condicoes: textoParaLinhas(form.condicoes), observacoes: form.observacoes.trim() || null,
      icone: form.icone, imagem_url: form.imagem_url, ativo: form.ativo, publico: form.publico, destaque: form.destaque, aceita_desconto: form.aceita_desconto,
    };
    let resp;
    if (form.id) {
      resp = await supabase.from("com_servicos").update(dados).eq("id", form.id).select("*").single();
    } else {
      const ultimo = Math.max(0, ...servicos.filter((s) => s.categoria_id === form.categoria_id).map((s) => s.ordem));
      resp = await supabase.from("com_servicos").insert({ ...dados, slug: `${slugify(form.nome)}-${Date.now().toString(36)}`, ordem: ultimo + 10 }).select("*").single();
    }
    setSalvando(false);
    if (resp.error) return mostrar(resp.error.message, true);
    const salvo = resp.data as Servico;
    setServicos((l) => (form.id ? l.map((s) => (s.id === salvo.id ? salvo : s)) : [...l, salvo]));
    setForm(null);
    mostrar(form.id ? "Serviço atualizado." : "Serviço criado.");
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div>
      {erroCarga && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erroCarga}</div></div>}

      <div className="com-barra">
        <div className="com-busca"><Icone nome="busca" /><input placeholder="Buscar serviço" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="com-segmento" role="tablist">
          {(["ativos", "inativos", "arquivados"] as Filtro[]).map((f) => (
            <button key={f} className={filtro === f ? "on" : ""} onClick={() => setFiltro(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
          ))}
        </div>
        <button className="com-btn lj" onClick={() => { setErros({}); setForm({ ...VAZIO, categoria_id: cat !== "todas" ? cat : "" }); }}>
          <Icone nome="mais" />Novo serviço
        </button>
      </div>

      <div className="com-chips" style={{ marginBottom: "1.25rem" }}>
        <button className={`com-chip${cat === "todas" ? " on" : ""}`} onClick={() => setCat("todas")}>Todas</button>
        {categorias.map((c) => (
          <button key={c.id} className={`com-chip${cat === c.id ? " on" : ""}`} onClick={() => setCat(c.id)}>
            <Icone nome={c.icone} />{c.nome}<span>{contagem[c.id] ?? 0}</span>
          </button>
        ))}
      </div>

      {carregando ? (
        <div className="com-carregando"><div /><div /><div /><div /></div>
      ) : grupos.length === 0 ? (
        <div className="com-lista"><div className="com-vazio"><Icone nome="etiqueta" /><b>Nenhum serviço aqui</b>{busca ? "Tente outra busca." : filtro === "arquivados" ? "Serviços arquivados aparecem aqui." : "Cadastre o primeiro serviço desta categoria."}</div></div>
      ) : grupos.map(({ cat: c, itens }) => (
        <section key={c.id} className="com-grupo">
          <div className="com-grupo-tit"><Icone nome={c.icone} />{c.nome}<em>{itens.length}</em></div>
          <div className="com-lista">
            {itens.map((s, i) => (
              <div key={s.id} className={`com-linha${!s.ativo || s.arquivado_em ? " apagada" : ""}`}>
                <div className="com-tile">{s.imagem_url ? <img src={s.imagem_url} alt="" /> : <Icone nome={s.icone} />}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="com-nome">{s.nome}</div>
                  {s.descricao_curta && <div className="com-desc">{s.descricao_curta}</div>}
                  <div className="com-tags">
                    {s.destaque && <span className="com-tag lj">Destaque</span>}
                    {!s.publico && <span className="com-tag"><Icone nome="olhoFechado" />Fora do catálogo</span>}
                    {!s.ativo && !s.arquivado_em && <span className="com-tag">Inativo</span>}
                    {s.arquivado_em && <span className="com-tag">Arquivado</span>}
                    {!s.aceita_desconto && <span className="com-tag">Sem desconto</span>}
                    {usoEmPacotes[s.id] ? <span className="com-tag preto">Em {usoEmPacotes[s.id]} pacote{usoEmPacotes[s.id] > 1 ? "s" : ""}</span> : null}
                    {s.prazo && <span className="com-tag">{s.prazo}</span>}
                  </div>
                </div>
                <div className="com-preco">
                  <b className={s.tipo_preco !== "fixo" ? "var" : ""}>{rotuloPreco(s.tipo_preco, s.preco_centavos)}</b>
                  {s.tipo_preco !== "sob_orcamento" && <small>por {s.unidade}</small>}
                </div>
                <div className="com-acoes">
                  {!s.arquivado_em && <>
                    <button className="com-icone-btn" title="Subir" disabled={i === 0} onClick={() => mover(s, -1)}><Icone nome="cima" /></button>
                    <button className="com-icone-btn" title="Descer" disabled={i === itens.length - 1} onClick={() => mover(s, 1)}><Icone nome="baixo" /></button>
                  </>}
                  <button className="com-icone-btn" title="Editar" onClick={() => { setErros({}); setForm(paraForm(s)); }}><Icone nome="editar" /></button>
                  <button className="com-icone-btn" title="Duplicar" onClick={() => duplicar(s)}><Icone nome="duplicar" /></button>
                  {!s.arquivado_em && (
                    <button className="com-icone-btn" title={s.ativo ? "Desativar" : "Ativar"}
                      onClick={() => atualizar(s.id, { ativo: !s.ativo }, s.ativo ? "Serviço desativado." : "Serviço ativado.")}>
                      <Icone nome={s.ativo ? "olhoFechado" : "olho"} />
                    </button>
                  )}
                  {s.arquivado_em ? (
                    <button className="com-icone-btn" title="Restaurar" onClick={() => atualizar(s.id, { arquivado_em: null, ativo: false }, "Serviço restaurado como inativo.")}><Icone nome="restaurar" /></button>
                  ) : (
                    <button className="com-icone-btn perigo" title="Arquivar"
                      onClick={() => {
                        const aviso = usoEmPacotes[s.id] ? `\n\nEle faz parte de ${usoEmPacotes[s.id]} pacote(s). Os pacotes continuam funcionando, mas vão mostrar um alerta.` : "";
                        if (confirm(`Arquivar "${s.nome}"? Ele sai do catálogo e dos novos orçamentos, mas o histórico dos orçamentos já emitidos fica guardado.${aviso}`))
                          atualizar(s.id, { arquivado_em: new Date().toISOString(), ativo: false }, "Serviço arquivado.");
                      }}>
                      <Icone nome="arquivo" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <Gaveta
        aberto={!!form}
        onFechar={() => setForm(null)}
        subtitulo={form?.id ? "Editar serviço" : "Novo serviço"}
        titulo={form?.nome || "Serviço sem nome"}
        rodape={<>
          <span style={{ fontSize: ".78rem", color: "#a1a1aa" }}>Orçamentos já emitidos não mudam.</span>
          <div style={{ display: "flex", gap: ".5rem" }}>
            <button className="com-btn borda" onClick={() => setForm(null)}>Cancelar</button>
            <button className="com-btn lj" onClick={salvar} disabled={salvando}><Icone nome="check" />{salvando ? "Salvando..." : "Salvar serviço"}</button>
          </div>
        </>}
      >
        {form && <>
          <div className="com-secao">
            <h3><Icone nome="etiqueta" />Identificação</h3>
            <div className="com-campos">
              <div className="com-campo cheio"><label>Nome do serviço</label><input value={form.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Vídeo comercial com roteiro" />{erros.nome && <span className="erro">{erros.nome}</span>}</div>
              <div className="com-campo"><label>Categoria</label>
                <select value={form.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}>
                  <option value="">Escolha...</option>
                  {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>{erros.categoria_id && <span className="erro">{erros.categoria_id}</span>}
              </div>
              <div className="com-campo"><label>Subcategoria <span className="dica">(opcional)</span></label><input value={form.subcategoria} onChange={(e) => set("subcategoria", e.target.value)} /></div>
              <div className="com-campo cheio"><label>Descrição curta</label><input value={form.descricao_curta} onChange={(e) => set("descricao_curta", e.target.value)} placeholder="Uma frase que aparece no card do catálogo" maxLength={140} /></div>
              <div className="com-campo cheio"><label>Descrição detalhada</label><textarea value={form.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Explique o que o cliente está contratando." /></div>
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="sacola" />Preço</h3>
            <div className="com-segmento">
              {(Object.keys(ROTULO_TIPO_PRECO) as TipoPreco[]).map((t) => (
                <button key={t} type="button" className={form.tipo_preco === t ? "on" : ""} onClick={() => set("tipo_preco", t)}>{ROTULO_TIPO_PRECO[t]}</button>
              ))}
            </div>
            <div className="com-campos tres">
              <div className="com-campo"><label>{form.tipo_preco === "a_partir" ? "Valor inicial" : "Preço"}</label>
                <CampoDinheiro valor={form.tipo_preco === "sob_orcamento" ? "" : form.preco} onChange={(v) => set("preco", v)} disabled={form.tipo_preco === "sob_orcamento"} placeholder={form.tipo_preco === "sob_orcamento" ? "Definido na proposta" : "0,00"} />
                {erros.preco && <span className="erro">{erros.preco}</span>}
              </div>
              <div className="com-campo"><label>Unidade de cobrança</label><input value={form.unidade} onChange={(e) => set("unidade", e.target.value)} placeholder="vídeo, arte, hora..." /></div>
              <div className="com-campo"><label>Prazo estimado</label><input value={form.prazo} onChange={(e) => set("prazo", e.target.value)} placeholder="5 dias úteis" /></div>
              <div className="com-campo"><label>Quantidade mínima</label><input inputMode="numeric" value={form.qtd_min} onChange={(e) => set("qtd_min", e.target.value.replace(/\D/g, ""))} />{erros.qtd_min && <span className="erro">{erros.qtd_min}</span>}</div>
              <div className="com-campo"><label>Quantidade máxima <span className="dica">(opcional)</span></label><input inputMode="numeric" value={form.qtd_max} onChange={(e) => set("qtd_max", e.target.value.replace(/\D/g, ""))} />{erros.qtd_max && <span className="erro">{erros.qtd_max}</span>}</div>
            </div>
            {form.tipo_preco === "sob_orcamento" && <div className="com-aviso info" style={{ margin: 0 }}><Icone nome="info" /><div>No catálogo aparece como <b>Sob orçamento</b>, nunca como gratuito. O cliente fica sabendo que o total é parcial.</div></div>}
          </div>

          <div className="com-secao">
            <h3><Icone nome="documento" />O que o cliente recebe</h3>
            <div className="com-campos">
              <div className="com-campo"><label>Entregáveis <span className="dica">(um por linha)</span></label><textarea value={form.entregaveis} onChange={(e) => set("entregaveis", e.target.value)} /></div>
              <div className="com-campo"><label>Benefícios <span className="dica">(um por linha)</span></label><textarea value={form.beneficios} onChange={(e) => set("beneficios", e.target.value)} /></div>
              <div className="com-campo"><label>Condições específicas <span className="dica">(uma por linha)</span></label><textarea value={form.condicoes} onChange={(e) => set("condicoes", e.target.value)} /></div>
              <div className="com-campo"><label>Observações comerciais <span className="dica">(internas)</span></label><textarea value={form.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></div>
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="imagem" />Apresentação</h3>
            <div className="com-campo"><label>Ícone</label>
              <div className="com-icones">
                {NOMES_ICONES.map((n) => (
                  <button key={n} type="button" className={form.icone === n ? "on" : ""} onClick={() => set("icone", n)} title={n}><Icone nome={n} /></button>
                ))}
              </div>
            </div>
            <div className="com-campo"><label>Imagem do serviço <span className="dica">(opcional)</span></label>
              <UploadImagem url={form.imagem_url} pasta="comercial/servicos" onChange={(u) => set("imagem_url", u)} />
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="olho" />Visibilidade</h3>
            <div className="com-chaves">
              <Chave ligado={form.ativo} onChange={(v) => set("ativo", v)} titulo="Ativo" texto="Pode entrar em orçamentos" />
              <Chave ligado={form.publico} onChange={(v) => set("publico", v)} titulo="No catálogo público" texto="Clientes conseguem ver" />
              <Chave ligado={form.destaque} onChange={(v) => set("destaque", v)} titulo="Destaque" texto="Aparece primeiro" />
              <Chave ligado={form.aceita_desconto} onChange={(v) => set("aceita_desconto", v)} titulo="Aceita desconto" texto="Em propostas internas" />
            </div>
          </div>
        </>}
      </Gaveta>
      <Toast />
    </div>
  );
}
