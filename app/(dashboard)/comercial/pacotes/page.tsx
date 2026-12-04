"use client";

// app/(dashboard)/comercial/pacotes/page.tsx — Pacotes e combos (composição + economia automática)
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  type Categoria, type Pacote, type PacoteItem, type Servico,
  analisarPacote, paraCampo, paraCentavos, reais, rotuloPreco, slugify, valorUnitarioPacote,
} from "@/lib/comercial";
import { CampoDinheiro, Chave, Gaveta, Icone, UploadImagem, linhasParaTexto, textoParaLinhas, useToast } from "@/components/comercial/ui";

type LinhaComp = { chave: string; servico_id: string; quantidade: string; descricao: string };
type Form = {
  id: string | null; nome: string; categoria_id: string; descricao: string; publico_alvo: string;
  tipo_preco: "fixo" | "a_partir"; preco: string; prazo: string; beneficios: string; condicoes: string;
  imagem_url: string | null; ativo: boolean; publico: boolean; destaque: boolean; premium: boolean;
  itens: LinhaComp[];
};
const novaChave = () => Math.random().toString(36).slice(2, 9);
const VAZIO: Form = {
  id: null, nome: "", categoria_id: "", descricao: "", publico_alvo: "", tipo_preco: "fixo", preco: "", prazo: "",
  beneficios: "", condicoes: "", imagem_url: null, ativo: true, publico: true, destaque: false, premium: false,
  itens: [{ chave: novaChave(), servico_id: "", quantidade: "1", descricao: "" }],
};

export default function PacotesPage() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState("todas");
  const [verArquivados, setVerArquivados] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const { mostrar, Toast } = useToast();

  const carregar = useCallback(async () => {
    const [c, s, p, i] = await Promise.all([
      supabase.from("com_categorias").select("*").order("ordem"),
      supabase.from("com_servicos").select("*").order("ordem"),
      supabase.from("com_pacotes").select("*").order("ordem"),
      supabase.from("com_pacote_itens").select("*").order("ordem"),
    ]);
    const erro = c.error || s.error || p.error || i.error;
    if (erro) setErroCarga(erro.message.includes("does not exist") ? "As tabelas do comercial ainda não existem. Rode o arquivo etapa21-comercial.sql no Supabase." : erro.message);
    const itens = (i.data ?? []) as PacoteItem[];
    setCategorias((c.data ?? []) as Categoria[]);
    setServicos((s.data ?? []) as Servico[]);
    setPacotes(((p.data ?? []) as Pacote[]).map((x) => ({ ...x, itens: itens.filter((it) => it.pacote_id === x.id) })));
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const mapaServ = useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);
  const mapaCat = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return pacotes
      .filter((p) => (verArquivados ? !!p.arquivado_em : !p.arquivado_em))
      .filter((p) => cat === "todas" || p.categoria_id === cat)
      .filter((p) => !q || `${p.nome} ${p.descricao ?? ""} ${p.publico_alvo ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => (mapaCat.get(a.categoria_id ?? "")?.ordem ?? 999) - (mapaCat.get(b.categoria_id ?? "")?.ordem ?? 999) || a.ordem - b.ordem);
  }, [pacotes, busca, cat, verArquivados, mapaCat]);

  const problemas = useMemo(() => pacotes.filter((p) => !p.arquivado_em && p.ativo).map((p) => ({ p, a: analisarPacote(p, p.itens ?? [], mapaServ) }))
    .filter(({ a }) => !a.vantajoso || a.servicosInativos.length), [pacotes, mapaServ]);

  const catsComPacote = useMemo(() => categorias.filter((c) => pacotes.some((p) => p.categoria_id === c.id && !p.arquivado_em)), [categorias, pacotes]);

  /* ações */
  async function atualizar(id: string, dados: Partial<Pacote>, ok: string) {
    const { error } = await supabase.from("com_pacotes").update(dados).eq("id", id);
    if (error) return mostrar(error.message, true);
    setPacotes((l) => l.map((p) => (p.id === id ? { ...p, ...dados } : p)));
    mostrar(ok);
  }

  async function mover(p: Pacote, dir: -1 | 1) {
    const irmaos = pacotes.filter((x) => x.categoria_id === p.categoria_id && !x.arquivado_em).sort((a, b) => a.ordem - b.ordem);
    const i = irmaos.findIndex((x) => x.id === p.id), j = i + dir;
    if (j < 0 || j >= irmaos.length) return;
    const r = [...irmaos]; [r[i], r[j]] = [r[j], r[i]];
    const novas = r.map((x, k) => ({ id: x.id, ordem: (k + 1) * 10 }));
    setPacotes((l) => l.map((x) => { const n = novas.find((y) => y.id === x.id); return n ? { ...x, ordem: n.ordem } : x; }));
    const res = await Promise.all(novas.map((n) => supabase.from("com_pacotes").update({ ordem: n.ordem }).eq("id", n.id)));
    if (res.some((x) => x.error)) { mostrar("Não foi possível salvar a nova ordem.", true); carregar(); }
  }

  function abrir(p?: Pacote) {
    setErros({});
    if (!p) return setForm({ ...VAZIO, categoria_id: cat !== "todas" ? cat : "", itens: [{ chave: novaChave(), servico_id: "", quantidade: "1", descricao: "" }] });
    setForm({
      id: p.id, nome: p.nome, categoria_id: p.categoria_id ?? "", descricao: p.descricao ?? "", publico_alvo: p.publico_alvo ?? "",
      tipo_preco: p.tipo_preco, preco: paraCampo(p.preco_centavos), prazo: p.prazo ?? "",
      beneficios: linhasParaTexto(p.beneficios), condicoes: linhasParaTexto(p.condicoes), imagem_url: p.imagem_url,
      ativo: p.ativo, publico: p.publico, destaque: p.destaque, premium: p.premium,
      itens: (p.itens ?? []).sort((a, b) => a.ordem - b.ordem).map((it) => ({ chave: novaChave(), servico_id: it.servico_id ?? "", quantidade: String(it.quantidade), descricao: it.descricao ?? "" })),
    });
  }

  async function duplicar(p: Pacote) {
    const { data, error } = await supabase.from("com_pacotes").insert({
      slug: `${p.slug}-copia-${Date.now().toString(36)}`, categoria_id: p.categoria_id, nome: `${p.nome} (cópia)`, descricao: p.descricao,
      publico_alvo: p.publico_alvo, tipo_preco: p.tipo_preco, preco_centavos: p.preco_centavos, imagem_url: p.imagem_url,
      beneficios: p.beneficios, condicoes: p.condicoes, prazo: p.prazo, ordem: p.ordem + 1, ativo: false, publico: p.publico, destaque: false, premium: p.premium,
    }).select("*").single();
    if (error || !data) return mostrar(error?.message ?? "Erro ao duplicar.", true);
    const itens = (p.itens ?? []).map((it) => ({ pacote_id: (data as Pacote).id, servico_id: it.servico_id, descricao: it.descricao, quantidade: it.quantidade, ordem: it.ordem }));
    if (itens.length) await supabase.from("com_pacote_itens").insert(itens);
    await carregar();
    mostrar("Cópia criada como inativa.");
  }

  /* editor */
  const analiseForm = useMemo(() => {
    if (!form) return null;
    const itens: PacoteItem[] = form.itens.map((l, k) => ({ servico_id: l.servico_id || null, descricao: l.descricao || null, quantidade: Math.max(1, Number(l.quantidade) || 1), ordem: k + 1 }));
    return analisarPacote({ preco_centavos: paraCentavos(form.preco) ?? 0 }, itens, mapaServ);
  }, [form, mapaServ]);

  function setLinha(chave: string, dados: Partial<LinhaComp>) {
    setForm((f) => f ? { ...f, itens: f.itens.map((l) => (l.chave === chave ? { ...l, ...dados } : l)) } : f);
  }
  function moverLinha(idx: number, dir: -1 | 1) {
    setForm((f) => {
      if (!f) return f;
      const j = idx + dir; if (j < 0 || j >= f.itens.length) return f;
      const it = [...f.itens]; [it[idx], it[j]] = [it[j], it[idx]];
      return { ...f, itens: it };
    });
  }

  async function salvar() {
    if (!form) return;
    const e: Record<string, string> = {};
    if (!form.nome.trim()) e.nome = "Informe o nome do pacote.";
    if (!form.categoria_id) e.categoria_id = "Escolha uma categoria.";
    const preco = paraCentavos(form.preco);
    if (preco == null || preco <= 0) e.preco = "Informe o preço do pacote.";
    const linhas = form.itens.filter((l) => l.servico_id || l.descricao.trim());
    if (!linhas.some((l) => l.servico_id)) e.itens = "Inclua pelo menos um serviço do cadastro.";
    setErros(e);
    if (Object.keys(e).length) return;

    setSalvando(true);
    const dados = {
      nome: form.nome.trim(), categoria_id: form.categoria_id, descricao: form.descricao.trim() || null, publico_alvo: form.publico_alvo.trim() || null,
      tipo_preco: form.tipo_preco, preco_centavos: preco!, prazo: form.prazo.trim() || null,
      beneficios: textoParaLinhas(form.beneficios), condicoes: textoParaLinhas(form.condicoes), imagem_url: form.imagem_url,
      ativo: form.ativo, publico: form.publico, destaque: form.destaque, premium: form.premium,
    };
    let id = form.id;
    if (id) {
      const { error } = await supabase.from("com_pacotes").update(dados).eq("id", id);
      if (error) { setSalvando(false); return mostrar(error.message, true); }
    } else {
      const ultimo = Math.max(0, ...pacotes.filter((p) => p.categoria_id === form.categoria_id).map((p) => p.ordem));
      const { data, error } = await supabase.from("com_pacotes").insert({ ...dados, slug: `${slugify(form.nome)}-${Date.now().toString(36)}`, ordem: ultimo + 10 }).select("id").single();
      if (error || !data) { setSalvando(false); return mostrar(error?.message ?? "Erro ao criar.", true); }
      id = (data as { id: string }).id;
    }
    // composição: troca inteira numa transação (orçamentos guardam a própria cópia, nada se perde)
    const ins = await supabase.rpc("com_salvar_pacote_itens", {
      p_pacote: id,
      p_itens: linhas.map((l) => ({ servico_id: l.servico_id || null, descricao: l.descricao.trim() || null, quantidade: Math.max(1, Number(l.quantidade) || 1) })),
    });
    setSalvando(false);
    if (ins.error) return mostrar(ins.error.message, true);
    setForm(null);
    await carregar();
    mostrar(form.id ? "Pacote atualizado." : "Pacote criado.");
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const servicosAtivos = servicos.filter((s) => !s.arquivado_em);

  return (
    <div>
      {erroCarga && <div className="com-aviso verm"><Icone nome="alerta" /><div>{erroCarga}</div></div>}
      {problemas.length > 0 && (
        <div className="com-aviso verm">
          <Icone nome="alerta" />
          <div>
            <b>{problemas.length} pacote{problemas.length > 1 ? "s precisam" : " precisa"} de atenção.</b>{" "}
            {problemas.map(({ p, a }) => `${p.nome}: ${!a.vantajoso ? "não está mais vantajoso" : `usa serviço inativo (${a.servicosInativos.join(", ")})`}`).join(" · ")}
          </div>
        </div>
      )}

      <div className="com-barra">
        <div className="com-busca"><Icone nome="busca" /><input placeholder="Buscar pacote" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="com-segmento">
          <button className={!verArquivados ? "on" : ""} onClick={() => setVerArquivados(false)}>Em uso</button>
          <button className={verArquivados ? "on" : ""} onClick={() => setVerArquivados(true)}>Arquivados</button>
        </div>
        <button className="com-btn lj" onClick={() => abrir()}><Icone nome="mais" />Novo pacote</button>
      </div>

      <div className="com-chips" style={{ marginBottom: "1.25rem" }}>
        <button className={`com-chip${cat === "todas" ? " on" : ""}`} onClick={() => setCat("todas")}>Todos</button>
        {catsComPacote.map((c) => (
          <button key={c.id} className={`com-chip${cat === c.id ? " on" : ""}`} onClick={() => setCat(c.id)}><Icone nome={c.icone} />{c.nome}</button>
        ))}
      </div>

      {carregando ? <div className="com-carregando"><div /><div /><div /></div> : lista.length === 0 ? (
        <div className="com-lista"><div className="com-vazio"><Icone nome="pacote" /><b>Nenhum pacote aqui</b>{verArquivados ? "Pacotes arquivados aparecem aqui." : "Monte o primeiro combinando serviços do cadastro."}</div></div>
      ) : (
        <div className="com-pacotes">
          {lista.map((p) => {
            const a = analisarPacote(p, p.itens ?? [], mapaServ);
            const unit = valorUnitarioPacote(p, p.itens ?? []);
            const irmaos = lista.filter((x) => x.categoria_id === p.categoria_id);
            const pos = irmaos.findIndex((x) => x.id === p.id);
            return (
              <article key={p.id} className={`com-pac${p.premium ? " premium" : ""}${(!a.vantajoso || a.servicosInativos.length) && p.ativo ? " alerta" : ""}${!p.ativo ? " apagada" : ""}`}>
                <div className="com-pac-cab">
                  <div>
                    <div className="cat">{mapaCat.get(p.categoria_id ?? "")?.nome ?? "Sem categoria"}</div>
                    <h3>{p.nome}</h3>
                    {p.publico_alvo && <div className="alvo">{p.publico_alvo}</div>}
                  </div>
                  <div className="com-tags" style={{ marginTop: 0, justifyContent: "flex-end" }}>
                    {p.premium && <span className="com-tag lj">Premium</span>}
                    {p.destaque && <span className="com-tag lj">Destaque</span>}
                    {!p.publico && <span className="com-tag">Fora do catálogo</span>}
                    {!p.ativo && <span className="com-tag">Inativo</span>}
                  </div>
                </div>
                <ul>
                  {(p.itens ?? []).sort((x, y) => x.ordem - y.ordem).map((it) => {
                    const s = it.servico_id ? mapaServ.get(it.servico_id) : null;
                    return (
                      <li key={it.id ?? it.ordem} className={s ? "" : "inc"}>
                        <b>{s ? `${it.quantidade}×` : "+"}</b>
                        <span>{it.descricao || s?.nome}{s && (!s.ativo || s.arquivado_em) ? " (serviço inativo)" : ""}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="com-pac-valores">
                  <div>
                    {a.individualCentavos > 0 && <s>Separado {reais(a.individualCentavos)}</s>}
                    <div className="final"><small>{p.tipo_preco === "a_partir" ? "A partir de" : "Pacote"}</small>{reais(p.preco_centavos)}</div>
                    {unit && <div style={{ fontSize: ".74rem", color: "#a1a1aa", fontWeight: 600 }}>{reais(unit.unitCentavos)} por unidade</div>}
                  </div>
                  <div className={`com-economia${a.vantajoso ? "" : " ruim"}`}>
                    {a.vantajoso ? <>Economia de {reais(a.economiaCentavos)}<span>{a.economiaPct.toLocaleString("pt-BR")}% sobre os itens avulsos</span></>
                      : <>Sem economia<span>{a.individualCentavos ? `Avulso sai ${reais(a.individualCentavos)}` : "Sem serviços com preço"}</span></>}
                  </div>
                </div>
                <div className="com-pac-rodape">
                  <div style={{ display: "flex" }}>
                    {!p.arquivado_em && <>
                      <button className="com-icone-btn" title="Subir" disabled={pos <= 0} onClick={() => mover(p, -1)}><Icone nome="cima" /></button>
                      <button className="com-icone-btn" title="Descer" disabled={pos === irmaos.length - 1} onClick={() => mover(p, 1)}><Icone nome="baixo" /></button>
                    </>}
                  </div>
                  <div style={{ display: "flex" }}>
                    <button className="com-icone-btn" title="Editar" onClick={() => abrir(p)}><Icone nome="editar" /></button>
                    <button className="com-icone-btn" title="Duplicar" onClick={() => duplicar(p)}><Icone nome="duplicar" /></button>
                    {!p.arquivado_em && <button className="com-icone-btn" title={p.ativo ? "Desativar" : "Ativar"} onClick={() => atualizar(p.id, { ativo: !p.ativo }, p.ativo ? "Pacote desativado." : "Pacote ativado.")}><Icone nome={p.ativo ? "olhoFechado" : "olho"} /></button>}
                    {p.arquivado_em
                      ? <button className="com-icone-btn" title="Restaurar" onClick={() => atualizar(p.id, { arquivado_em: null, ativo: false }, "Pacote restaurado como inativo.")}><Icone nome="restaurar" /></button>
                      : <button className="com-icone-btn perigo" title="Arquivar" onClick={() => { if (confirm(`Arquivar "${p.nome}"? Orçamentos já emitidos continuam com ele.`)) atualizar(p.id, { arquivado_em: new Date().toISOString(), ativo: false }, "Pacote arquivado."); }}><Icone nome="arquivo" /></button>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Gaveta aberto={!!form} onFechar={() => setForm(null)} subtitulo={form?.id ? "Editar pacote" : "Novo pacote"} titulo={form?.nome || "Pacote sem nome"}
        rodape={<>
          <span style={{ fontSize: ".78rem", color: "#a1a1aa" }}>Economia calculada com os preços atuais.</span>
          <div style={{ display: "flex", gap: ".5rem" }}>
            <button className="com-btn borda" onClick={() => setForm(null)}>Cancelar</button>
            <button className="com-btn lj" onClick={salvar} disabled={salvando}><Icone nome="check" />{salvando ? "Salvando..." : "Salvar pacote"}</button>
          </div>
        </>}>
        {form && analiseForm && <>
          <div className="com-calc">
            <div><div className="k">Itens separados</div><div className="v">{reais(analiseForm.individualCentavos)}</div></div>
            <div><div className="k">Preço do pacote</div><div className="v lj">{reais(paraCentavos(form.preco) ?? 0)}</div></div>
            <div><div className="k">Economia</div><div className={`v ${analiseForm.vantajoso ? "verde" : "verm"}`}>{analiseForm.vantajoso ? `${reais(analiseForm.economiaCentavos)} · ${analiseForm.economiaPct.toLocaleString("pt-BR")}%` : "Sem economia"}</div></div>
          </div>
          {!analiseForm.vantajoso && analiseForm.individualCentavos > 0 && <div className="com-aviso verm" style={{ margin: 0 }}><Icone nome="alerta" /><div>O pacote está custando igual ou mais que os serviços separados. O catálogo não vai sugerir ele como economia.</div></div>}
          {analiseForm.temVariavel && <div className="com-aviso info" style={{ margin: 0 }}><Icone nome="info" /><div>Há serviços com preço “a partir de”. A economia vale para o escopo básico.</div></div>}

          <div className="com-secao">
            <h3><Icone nome="pacote" />Composição</h3>
            <div className="com-comp">
              {form.itens.map((l, idx) => {
                const s = l.servico_id ? mapaServ.get(l.servico_id) : null;
                return (
                  <div key={l.chave} className="com-comp-linha">
                    <select value={l.servico_id} onChange={(e) => setLinha(l.chave, { servico_id: e.target.value })}>
                      <option value="">Item incluso (sem preço próprio)</option>
                      {categorias.map((c) => (
                        <optgroup key={c.id} label={c.nome}>
                          {servicosAtivos.filter((s2) => s2.categoria_id === c.id).map((s2) => (
                            <option key={s2.id} value={s2.id}>{s2.nome} — {rotuloPreco(s2.tipo_preco, s2.preco_centavos)}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <input inputMode="numeric" value={l.quantidade} onChange={(e) => setLinha(l.chave, { quantidade: e.target.value.replace(/\D/g, "") })} aria-label="Quantidade" disabled={!l.servico_id} />
                    <input className="desc" value={l.descricao} onChange={(e) => setLinha(l.chave, { descricao: e.target.value })} placeholder={s ? `Texto no catálogo (padrão: ${s.nome})` : "Ex.: Cronograma de divulgação"} />
                    <div style={{ display: "flex" }}>
                      <button type="button" className="com-icone-btn" disabled={idx === 0} onClick={() => moverLinha(idx, -1)} title="Subir"><Icone nome="cima" /></button>
                      <button type="button" className="com-icone-btn perigo" onClick={() => setForm((f) => f ? { ...f, itens: f.itens.filter((x) => x.chave !== l.chave) } : f)} title="Remover"><Icone nome="lixeira" /></button>
                    </div>
                  </div>
                );
              })}
              {erros.itens && <span style={{ fontSize: ".78rem", color: "#dc2626", fontWeight: 600 }}>{erros.itens}</span>}
              <div><button type="button" className="com-btn borda mini" onClick={() => setForm((f) => f ? { ...f, itens: [...f.itens, { chave: novaChave(), servico_id: "", quantidade: "1", descricao: "" }] } : f)}><Icone nome="mais" />Adicionar item</button></div>
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="etiqueta" />Dados do pacote</h3>
            <div className="com-campos">
              <div className="com-campo cheio"><label>Nome</label><input value={form.nome} onChange={(e) => set("nome", e.target.value)} />{erros.nome && <span className="erro">{erros.nome}</span>}</div>
              <div className="com-campo"><label>Categoria</label>
                <select value={form.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}>
                  <option value="">Escolha...</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>{erros.categoria_id && <span className="erro">{erros.categoria_id}</span>}
              </div>
              <div className="com-campo"><label>Indicado para</label><input value={form.publico_alvo} onChange={(e) => set("publico_alvo", e.target.value)} placeholder="Ex.: Inaugurações e novas unidades" /></div>
              <div className="com-campo cheio"><label>Descrição</label><textarea value={form.descricao} onChange={(e) => set("descricao", e.target.value)} /></div>
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="sacola" />Preço</h3>
            <div className="com-segmento">
              <button type="button" className={form.tipo_preco === "fixo" ? "on" : ""} onClick={() => set("tipo_preco", "fixo")}>Preço fixo</button>
              <button type="button" className={form.tipo_preco === "a_partir" ? "on" : ""} onClick={() => set("tipo_preco", "a_partir")}>A partir de</button>
            </div>
            <div className="com-campos">
              <div className="com-campo"><label>Preço do pacote</label><CampoDinheiro valor={form.preco} onChange={(v) => set("preco", v)} />{erros.preco && <span className="erro">{erros.preco}</span>}</div>
              <div className="com-campo"><label>Prazo estimado</label><input value={form.prazo} onChange={(e) => set("prazo", e.target.value)} placeholder="5 dias úteis" /></div>
              <div className="com-campo"><label>Benefícios <span className="dica">(um por linha)</span></label><textarea value={form.beneficios} onChange={(e) => set("beneficios", e.target.value)} /></div>
              <div className="com-campo"><label>Condições específicas <span className="dica">(uma por linha)</span></label><textarea value={form.condicoes} onChange={(e) => set("condicoes", e.target.value)} /></div>
            </div>
          </div>

          <div className="com-secao">
            <h3><Icone nome="olho" />Apresentação e visibilidade</h3>
            <UploadImagem url={form.imagem_url} pasta="comercial/pacotes" onChange={(u) => set("imagem_url", u)} />
            <div className="com-chaves">
              <Chave ligado={form.ativo} onChange={(v) => set("ativo", v)} titulo="Ativo" texto="Pode entrar em orçamentos" />
              <Chave ligado={form.publico} onChange={(v) => set("publico", v)} titulo="No catálogo público" />
              <Chave ligado={form.destaque} onChange={(v) => set("destaque", v)} titulo="Destaque" texto="Aparece primeiro" />
              <Chave ligado={form.premium} onChange={(v) => set("premium", v)} titulo="Apresentação premium" texto="Card escuro especial" />
            </div>
          </div>
        </>}
      </Gaveta>
      <Toast />
    </div>
  );
}
