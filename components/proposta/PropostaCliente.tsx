"use client";

// components/proposta/PropostaCliente.tsx — Proposta online: escopo, investimento, condições, aprovação e pedido de ajuste.
import { useEffect, useState } from "react";
import { reais } from "@/lib/comercial";
import { dataBR } from "@/lib/orcamento";
import type { PropostaPublica } from "@/lib/proposta";

/* ───────── ícones de linha ───────── */
const IC: Record<string, string> = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
  whats: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M8.5 9.5c.5 2.5 2.5 4.5 5 5l1.2-1.2a1 1 0 0 1 1-.2l1.6.6a1 1 0 0 1 .6 1V16a1.5 1.5 0 0 1-1.6 1.5A9.5 9.5 0 0 1 6.5 8.1 1.5 1.5 0 0 1 8 6.5h1.3a1 1 0 0 1 1 .6l.6 1.6a1 1 0 0 1-.2 1z"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>',
  editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  carteira: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M15 12h6v-4h-6a2 2 0 0 0 0 4z"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  alerta: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4.5M12 8h.01"/>',
  pacote: '<path d="m21 8-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>',
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  instagram: '<rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
function Icone({ nome, className }: { nome: string; className?: string }) {
  return <svg className={`ic ${className ?? ""}`} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: IC[nome] ?? "" }} />;
}

const precoItem = (i: PropostaPublica["itens"][number]) =>
  i.tipo_preco === "sob_orcamento" && i.unit == null ? "A definir" : `${i.tipo_preco === "a_partir" ? "A partir de " : ""}${reais(i.total)}`;

function sessaoId(): string {
  try {
    let s = sessionStorage.getItem("mf-proposta-sessao");
    if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem("mf-proposta-sessao", s); }
    return s;
  } catch { return ""; }
}

type Folha = null | "aprovar" | "ajuste";

export function PropostaCliente({ p }: { p: PropostaPublica }) {
  const [estado, setEstado] = useState(p.estado);
  const [aprovacao, setAprovacao] = useState(p.aprovacao);
  const [ajusteEm, setAjusteEm] = useState(p.ajuste_em);
  const [folha, setFolha] = useState<Folha>(null);
  const [nome, setNome] = useState(p.cliente.nome ?? "");
  const [doc, setDoc] = useState("");
  const [aceite, setAceite] = useState(false);
  const [msgAjuste, setMsgAjuste] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState<null | { tipo: "aprovado" | "ajuste"; whatsapp: string; mensagem: string }>(null);

  const t = p.tot;
  const estimado = t.temVariavel || t.temSobOrcamento;
  const podeAprovar = estado === "aberta" && !p.previa && !t.temSobOrcamento;
  const podeAjuste = (estado === "aberta" || estado === "vencida") && !p.previa;
  const para = p.cliente.empresa || p.cliente.nome || "";
  const pdf = `/api/proposta/pdf?token=${p.token}`;
  const waBase = p.empresa.whatsapp
    ? `https://wa.me/${p.empresa.whatsapp}?text=${encodeURIComponent(`Olá! Estou vendo a proposta ${p.numero} e tenho uma dúvida.`)}`
    : null;

  // visualização real (só no navegador; robôs de prévia de link não executam isso)
  useEffect(() => {
    if (p.previa) return;
    fetch("/api/proposta/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "visualizar", token: p.token, sessao: sessaoId() }), keepalive: true }).catch(() => {});
  }, [p.previa, p.token]);

  useEffect(() => {
    document.body.style.overflow = folha ? "hidden" : "";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !enviando) setFolha(null); };
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [folha, enviando]);

  function abrir(f: Folha) { setErro(""); setSucesso(null); setFolha(f); }

  async function enviar(acao: "aprovar" | "ajuste") {
    setEnviando(true); setErro("");
    try {
      const r = await fetch("/api/proposta/acao", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(acao === "aprovar"
          ? { acao, token: p.token, versao: p.versao, nome, documento: doc, aceite }
          : { acao, token: p.token, mensagem: msgAjuste, nome }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível concluir. Tente de novo."); return; }
      if (acao === "aprovar") {
        setEstado("aprovada");
        setAprovacao({ nome, em: j.aprovado_em ?? new Date().toISOString(), versao: p.versao });
      } else {
        setAjusteEm(new Date().toISOString());
        setMsgAjuste("");
      }
      setSucesso({ tipo: acao === "aprovar" ? "aprovado" : "ajuste", whatsapp: j.whatsapp ?? "", mensagem: j.mensagem ?? "" });
    } catch {
      setErro("Sem conexão. Confira a internet e tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const itensQtd = p.itens.reduce((s, i) => s + i.quantidade, 0);

  return (
    <main className="pp">
      {p.previa && <div className="pp-previa"><Icone nome="olho" />Pré-visualização da equipe: o cliente vê exatamente isto. Ações desativadas e o acesso não conta como visualização.</div>}

      {/* ── Cabeçalho ── */}
      <header className="pp-hero">
        <div className="pp-hero-fundo" />
        <div className="pp-hero-vela" />
        <div className="pp-visor"><i /><i /><i /><i /></div>
        <div className="pp-largura">
          <div className="pp-topo">
            <img src="/logo-branca.png" alt={p.empresa.nome} />
            <span className="pp-hud">Proposta {p.numero}</span>
          </div>
          <div className="pp-hero-conteudo">
            <span className="pp-rotulo">Proposta comercial</span>
            <h1>{p.titulo || (para ? `Proposta para ${para}` : "Sua proposta")}</h1>
            {para && <p>Preparada para <b>{p.cliente.nome && p.cliente.empresa ? `${p.cliente.nome} · ${p.cliente.empresa}` : para}</b>{p.cliente.cidade ? ` · ${p.cliente.cidade}` : ""}</p>}
          </div>
          <div className="pp-fatos">
            <div><span>Investimento{estimado ? " estimado" : ""}</span><b>{reais(t.total)}</b></div>
            <div><span>Emitida em</span><b>{dataBR(p.emitido_em)}</b></div>
            <div><span>Válida até</span><b>{dataBR(p.validade)}</b></div>
            <div><span>Versão</span><b>{p.versao}</b></div>
          </div>
        </div>
      </header>

      {/* ── Situação ── */}
      <div className="pp-largura">
        {estado === "aprovada" && aprovacao && (
          <div className="pp-faixa verde"><Icone nome="escudo" /><div><b>Proposta aprovada</b><span>{aprovacao.nome ? `Aprovada por ${aprovacao.nome}` : "Aprovada"}{aprovacao.em ? ` em ${dataBR(aprovacao.em, true)}` : ""} · versão {aprovacao.versao}. Nossa equipe já foi avisada.</span></div></div>
        )}
        {estado === "atualizando" && (
          <div className="pp-faixa ambar"><Icone nome="editar" /><div><b>Estamos atualizando esta proposta</b><span>Você está vendo a versão {p.versao}. Assim que a nova versão ficar pronta, ela aparece neste mesmo link.</span></div></div>
        )}
        {estado === "vencida" && (
          <div className="pp-faixa cinza"><Icone nome="relogio" /><div><b>O prazo desta proposta terminou</b><span>Os valores podem ter mudado. Peça uma proposta atualizada e respondemos rapidinho.</span></div></div>
        )}
        {estado === "recusada" && (
          <div className="pp-faixa cinza"><Icone nome="info" /><div><b>Proposta encerrada</b><span>Se quiser retomar, fale com a gente e montamos uma nova.</span></div></div>
        )}
        {estado === "aberta" && ajusteEm && (
          <div className="pp-faixa ambar"><Icone nome="editar" /><div><b>Pedido de ajuste recebido</b><span>Recebemos seu pedido em {dataBR(ajusteEm, true)}. Você ainda pode aprovar esta versão, se preferir.</span></div></div>
        )}
      </div>

      <div className="pp-largura pp-grade">
        <div className="pp-conteudo">
          {p.apresentacao && (
            <section className="pp-secao">
              <span className="pp-rotulo escuro">Apresentação</span>
              <p className="pp-texto">{p.apresentacao}</p>
            </section>
          )}

          <section className="pp-secao">
            <span className="pp-rotulo escuro">Escopo dos serviços</span>
            <h2>O que está incluído</h2>
            <div className="pp-itens">
              {p.itens.map((i, k) => (
                <article key={k} className={`pp-item ${i.tipo === "pacote" ? "pacote" : ""}`}>
                  <div className="pp-item-num">{String(k + 1).padStart(2, "0")}</div>
                  <div className="pp-item-corpo">
                    <div className="pp-item-cab">
                      <div>
                        <h3>{i.quantidade > 1 && <span className="qtd">{i.quantidade}×</span>}{i.nome}{i.tipo === "pacote" && <span className="pp-selo"><Icone nome="pacote" />Pacote</span>}</h3>
                        {i.descricao && <p>{i.descricao}</p>}
                      </div>
                      <div className="pp-item-preco">
                        <b>{precoItem(i)}</b>
                        {i.quantidade > 1 && i.unit != null && <small>{reais(i.unit)} cada</small>}
                        {i.tipo === "pacote" && i.original != null && i.unit != null && i.original > i.unit && <small className="verde">Economia de {reais((i.original - i.unit) * i.quantidade)}</small>}
                        {i.desconto > 0 && <small className="verde">Desconto de {reais(i.desconto)}</small>}
                      </div>
                    </div>
                    {i.componentes.length > 0 && (
                      <ul className="pp-comp">{i.componentes.map((c, n) => <li key={n}><Icone nome="check" />{c.quantidade > 1 ? `${c.quantidade}× ` : ""}{c.nome}</li>)}</ul>
                    )}
                    {i.entregaveis.length > 0 && (
                      <ul className="pp-entreg">{i.entregaveis.map((e, n) => <li key={n}><Icone nome="check" />{e}</li>)}</ul>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="pp-secao">
            <span className="pp-rotulo escuro">Investimento</span>
            <h2>Demonstrativo financeiro</h2>
            <div className="pp-demo">
              <div className="lin"><span>Subtotal ({itensQtd} {itensQtd === 1 ? "item" : "itens"})</span><b>{reais(t.subtotal + t.descontoItens)}</b></div>
              {t.economiaPacotes > 0 && <div className="lin verde"><span>Economia com pacotes <small>(já aplicada nos preços)</small></span><b>{reais(t.economiaPacotes)}</b></div>}
              {t.descontoItens > 0 && <div className="lin"><span>Descontos nos itens</span><b>− {reais(t.descontoItens)}</b></div>}
              {t.descontoGeral > 0 && <div className="lin"><span>Desconto</span><b>− {reais(t.descontoGeral)}</b></div>}
              {t.taxas.map((x, n) => <div key={n} className="lin"><span>{x.descricao}</span><b>+ {reais(x.valor)}</b></div>)}
              <div className="lin total"><span>{estimado ? "Investimento estimado" : "Investimento total"}</span><b>{reais(t.total)}</b></div>
              <div className="pp-parcelas">
                <div><span>Entrada {p.entrada_pct}%</span><b>{reais(t.entrada)}</b></div>
                <div><span>Na entrega</span><b>{reais(t.restante)}</b></div>
              </div>
              {t.verbaMidia > 0 && (
                <div className="pp-midia"><Icone nome="info" /><div><b>Verba de anúncios: {reais(t.verbaMidia)}</b><span>Paga direto à plataforma de anúncios. Não faz parte do valor da proposta.</span></div></div>
              )}
              {t.temVariavel && <p className="pp-nota">Itens “a partir de” têm valor estimado, sujeito à confirmação do escopo.</p>}
              {t.temSobOrcamento && <p className="pp-nota">Há itens com valor a definir. Fale com a gente antes de aprovar.</p>}
            </div>
          </section>

          <section className="pp-secao">
            <span className="pp-rotulo escuro">Condições comerciais</span>
            <h2>Como funciona</h2>
            <div className="pp-tiles">
              <div><Icone nome="carteira" /><span>Pagamento</span><b>{p.pagamento || `${p.entrada_pct}% na contratação e o restante na entrega`}</b></div>
              {p.prazo && <div><Icone nome="relogio" /><span>Prazo</span><b>{p.prazo}</b></div>}
              <div><Icone nome="calendario" /><span>Validade</span><b>{p.validade ? `Até ${dataBR(p.validade)}` : "—"}</b></div>
            </div>
            {p.condicoes.length > 0 && <ul className="pp-cond">{p.condicoes.map((c, n) => <li key={n}>{c}</li>)}</ul>}
            {p.observacoes && <div className="pp-obs"><b>Observações</b><p>{p.observacoes}</p></div>}
          </section>
        </div>

        {/* ── Resumo / ações ── */}
        <aside className="pp-lado">
          <div className="pp-cartao">
            <div className="pp-cartao-fundo" />
            <div className="pp-cartao-in">
              <span className="pp-rotulo">{estimado ? "Investimento estimado" : "Investimento"}</span>
              <div className="pp-total">{reais(t.total)}</div>
              <div className="pp-cartao-parc">
                <div><span>Entrada {p.entrada_pct}%</span><b>{reais(t.entrada)}</b></div>
                <div><span>Na entrega</span><b>{reais(t.restante)}</b></div>
              </div>
              <div className="pp-acoes">
                {estado === "aprovada" ? (
                  <div className="pp-ok"><Icone nome="check" />Proposta aprovada</div>
                ) : (
                  <button className="pp-btn lj cheio" disabled={!podeAprovar} onClick={() => abrir("aprovar")}><Icone nome="check" />Aprovar proposta</button>
                )}
                {podeAjuste && <button className="pp-btn vidro cheio" onClick={() => abrir("ajuste")}><Icone nome="editar" />{estado === "vencida" ? "Pedir proposta atualizada" : "Pedir ajuste"}</button>}
                <div className="pp-acoes-2">
                  {waBase && <a className="pp-btn vidro mini" href={waBase} target="_blank" rel="noopener noreferrer"><Icone nome="whats" />WhatsApp</a>}
                  <a className="pp-btn vidro mini" href={`${pdf}&baixar=1`}><Icone nome="pdf" />Baixar PDF</a>
                </div>
              </div>
              {estado === "aberta" && <p className="pp-cartao-nota"><Icone nome="escudo" />A aprovação online registra seu aceite desta versão. Não substitui a assinatura de contrato, quando houver.</p>}
            </div>
          </div>
        </aside>
      </div>

      {/* ── Rodapé ── */}
      <footer className="pp-rodape">
        <div className="pp-largura pp-rodape-in">
          <div>
            <img src="/logo-branca.png" alt={p.empresa.nome} />
            <p>Marketing, produção audiovisual, design e tecnologia{p.empresa.cidade ? ` · ${p.empresa.cidade}` : ""}.</p>
          </div>
          <div className="pp-contatos">
            {p.empresa.whatsapp && <a href={`https://wa.me/${p.empresa.whatsapp}`} target="_blank" rel="noopener noreferrer"><Icone nome="whats" />{p.empresa.whatsapp_texto || "WhatsApp"}</a>}
            {p.empresa.email && <a href={`mailto:${p.empresa.email}`}><Icone nome="email" />{p.empresa.email}</a>}
            {p.empresa.instagram && <a href={`https://instagram.com/${p.empresa.instagram.replace(/^@/, "")}`} target="_blank" rel="noopener noreferrer"><Icone nome="instagram" />{p.empresa.instagram.startsWith("@") ? p.empresa.instagram : `@${p.empresa.instagram}`}</a>}
          </div>
        </div>
        <div className="pp-largura pp-rodape-fim">{p.empresa.nome}{p.empresa.cnpj ? ` · CNPJ ${p.empresa.cnpj}` : ""} · Proposta {p.numero} · versão {p.versao}</div>
      </footer>

      {/* ── Barra do celular ── */}
      <div className="pp-barra">
        <div><span>{estimado ? "Estimado" : "Total"}</span><b>{reais(t.total)}</b></div>
        {estado === "aprovada"
          ? <span className="pp-ok mini"><Icone nome="check" />Aprovada</span>
          : podeAprovar
            ? <button className="pp-btn lj" onClick={() => abrir("aprovar")}>Aprovar</button>
            : podeAjuste
              ? <button className="pp-btn lj" onClick={() => abrir("ajuste")}>{estado === "vencida" ? "Atualizar" : "Ajuste"}</button>
              : waBase ? <a className="pp-btn lj" href={waBase} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
      </div>

      {/* ── Folhas: aprovar / ajuste ── */}
      {folha && (
        <div className="pp-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget && !enviando) setFolha(null); }}>
          <div className="pp-folha" role="dialog" aria-modal="true">
            <div className="pp-folha-cab">
              <h2>{sucesso ? (sucesso.tipo === "aprovado" ? "Tudo certo!" : "Pedido enviado") : folha === "aprovar" ? "Aprovar proposta" : estado === "vencida" ? "Pedir proposta atualizada" : "Pedir ajuste"}</h2>
              <button className="pp-x" onClick={() => !enviando && setFolha(null)} aria-label="Fechar"><Icone nome="fechar" /></button>
            </div>

            {sucesso ? (
              <div className="pp-folha-corpo pp-sucesso">
                <div className="pp-sucesso-ic"><Icone nome="check" /></div>
                {sucesso.tipo === "aprovado" ? <>
                  <h3>Proposta {p.numero} aprovada</h3>
                  <p>Obrigado pela confiança! Nossa equipe já recebeu o aviso e vai falar com você para combinar os próximos passos.</p>
                  <ol className="pp-passos">
                    <li><b>Contato da equipe</b><span>Confirmamos os detalhes e o cronograma.</span></li>
                    {t.entrada > 0 && <li><b>Entrada de {reais(t.entrada)}</b><span>Enviamos os dados para pagamento.</span></li>}
                    <li><b>Início do trabalho</b><span>Começamos na data combinada.</span></li>
                  </ol>
                </> : <>
                  <h3>Recebemos seu pedido</h3>
                  <p>Nossa equipe vai revisar e enviar a nova versão neste mesmo link.</p>
                </>}
                {sucesso.whatsapp && (
                  <a className="pp-btn lj cheio" href={`https://wa.me/${sucesso.whatsapp}?text=${encodeURIComponent(sucesso.mensagem)}`} target="_blank" rel="noopener noreferrer"><Icone nome="whats" />Avisar no WhatsApp</a>
                )}
                <button className="pp-btn borda cheio" onClick={() => setFolha(null)}>Voltar para a proposta</button>
              </div>
            ) : folha === "aprovar" ? (
              <form className="pp-folha-corpo" onSubmit={(e) => { e.preventDefault(); if (aceite && nome.trim().length >= 3) enviar("aprovar"); }}>
                <div className="pp-conf">
                  <div><span>Proposta</span><b>{p.numero} · versão {p.versao}</b></div>
                  <div><span>{estimado ? "Investimento estimado" : "Investimento"}</span><b className="lj">{reais(t.total)}</b></div>
                  <div><span>Entrada {p.entrada_pct}%</span><b>{reais(t.entrada)}</b></div>
                  <div><span>Na entrega</span><b>{reais(t.restante)}</b></div>
                </div>
                <label className="pp-campo"><span>Seu nome completo</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required minLength={3} maxLength={150} /></label>
                <label className="pp-campo"><span>CPF ou CNPJ <em>(opcional)</em></span><input value={doc} onChange={(e) => setDoc(e.target.value)} inputMode="numeric" maxLength={20} /></label>
                <label className="pp-aceite">
                  <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
                  <span>Li a proposta e concordo com o escopo, os valores e as condições desta versão.</span>
                </label>
                <p className="pp-miuda">Registramos seu nome, a data e a versão aprovada. A aprovação online não substitui a assinatura de contrato, quando houver.</p>
                {erro && <div className="pp-erro"><Icone nome="alerta" />{erro}</div>}
                <button className="pp-btn lj cheio" type="submit" disabled={enviando || !aceite || nome.trim().length < 3}>{enviando ? "Registrando..." : <><Icone nome="check" />Confirmar aprovação</>}</button>
              </form>
            ) : (
              <form className="pp-folha-corpo" onSubmit={(e) => { e.preventDefault(); if (msgAjuste.trim().length >= 5) enviar("ajuste"); }}>
                <p className="pp-texto pequeno">{estado === "vencida" ? "Conte se algo mudou no que você precisa. Enviamos uma versão nova com os valores atualizados." : "Quer trocar, incluir ou tirar algum item? Ajustar prazo ou forma de pagamento? Escreva aqui que a gente prepara uma nova versão."}</p>
                <label className="pp-campo"><span>O que você gostaria de ajustar?</span><textarea rows={5} value={msgAjuste} onChange={(e) => setMsgAjuste(e.target.value)} maxLength={1500} placeholder="Ex.: incluir mais 2 vídeos e dividir a entrada em duas vezes" required /></label>
                <label className="pp-campo"><span>Seu nome <em>(opcional)</em></span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={120} /></label>
                {erro && <div className="pp-erro"><Icone nome="alerta" />{erro}</div>}
                <button className="pp-btn lj cheio" type="submit" disabled={enviando || msgAjuste.trim().length < 5}>{enviando ? "Enviando..." : <><Icone nome="seta" />Enviar pedido</>}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
