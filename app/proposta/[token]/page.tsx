// app/proposta/[token]/page.tsx — Proposta online do cliente (sem login, pelo link com token).
// Mostra a ÚLTIMA VERSÃO ENVIADA. ?previa=1 abre para a equipe sem contar como visualização.
import type { Metadata, Viewport } from "next";
import "../proposta.css";
import { adminDb } from "@/lib/catalogo-server";
import { carregarProposta, ehEquipe, STATUS_PUBLICOS, TOKEN_OK } from "@/lib/proposta-server";
import { vencido, whatsDigitos } from "@/lib/orcamento";
import type { EstadoProposta, PropostaPublica } from "@/lib/proposta";
import { PropostaCliente } from "@/components/proposta/PropostaCliente";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sua proposta | MarketForge",
  description: "Veja o escopo, os valores e as condições e aprove online.",
  robots: { index: false, follow: false },
  openGraph: { title: "Sua proposta | MarketForge", description: "Veja o escopo, os valores e as condições e aprove online.", images: ["/icon-512.png"] },
};
export const viewport: Viewport = { themeColor: "#101010", width: "device-width", initialScale: 1, viewportFit: "cover" };

type Empresa = PropostaPublica["empresa"];

async function lerEmpresa(): Promise<Empresa> {
  const { data } = await adminDb().from("com_config").select("valor").eq("chave", "empresa").maybeSingle();
  const e = ((data as { valor?: Record<string, string> } | null)?.valor ?? {});
  return {
    nome: e.nome || "MarketForge", whatsapp: whatsDigitos(e.whatsapp), whatsapp_texto: e.whatsapp_texto || "",
    email: e.email || "", instagram: e.instagram || "", cidade: e.cidade || "", cnpj: e.cnpj || "",
  };
}

function Indisponivel({ titulo, texto, empresa }: { titulo: string; texto: string; empresa: Empresa | null }) {
  const wa = empresa?.whatsapp ? `https://wa.me/${empresa.whatsapp}?text=${encodeURIComponent("Olá! Tentei abrir uma proposta pelo link, mas ela não está disponível.")}` : null;
  return (
    <main className="pp pp-vazio">
      <div className="pp-vazio-fundo" />
      <div className="pp-vazio-caixa">
        <img src="/logo-branca.png" alt="MarketForge" className="pp-vazio-logo" />
        <h1>{titulo}</h1>
        <p>{texto}</p>
        {wa && <a className="pp-btn lj" href={wa} target="_blank" rel="noopener noreferrer">Falar no WhatsApp</a>}
      </div>
    </main>
  );
}

export default async function PropostaPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  if (!TOKEN_OK.test(token)) return <Indisponivel titulo="Proposta não encontrada" texto="Confira se o link está completo ou peça um novo para a nossa equipe." empresa={null} />;

  let empresa: Empresa | null = null;
  try {
    const db = adminDb();
    const [dados, emp] = await Promise.all([carregarProposta(db, { token }), lerEmpresa()]);
    empresa = emp;
    if (!dados) return <Indisponivel titulo="Proposta não encontrada" texto="Confira se o link está completo ou peça um novo para a nossa equipe." empresa={emp} />;
    const a = dados.atual;
    if (a.link_revogado) return <Indisponivel titulo="Link desativado" texto="Este link não está mais ativo. Fale com a gente para receber a versão atual da proposta." empresa={emp} />;
    if (a.status === "cancelado") return <Indisponivel titulo="Proposta cancelada" texto="Esta proposta foi cancelada. Se ainda tiver interesse, fale com a gente e montamos uma nova." empresa={emp} />;
    if (a.versao_atual < 1 || !STATUS_PUBLICOS.includes(a.status)) return <Indisponivel titulo="Proposta em preparação" texto="Nossa equipe ainda está finalizando esta proposta. Você recebe o link assim que ela estiver pronta." empresa={emp} />;

    const previa = sp.previa ? await ehEquipe() : false;
    const o = dados.orc;

    // estado que o cliente vê
    let estado: EstadoProposta = "aberta";
    if (a.status === "aprovado" || a.status === "convertido") estado = "aprovada";
    else if (a.status === "recusado") estado = "recusada";
    else if (a.status === "aguardando_envio" || a.status === "em_analise") estado = "atualizando";
    else if (a.status === "expirado" || vencido(a.validade, a.status)) estado = "vencida";

    // venceu e ninguém marcou ainda: registra (relatórios ficam certos)
    if (estado === "vencida" && a.status !== "expirado" && !previa) {
      const { data: mudou } = await db.from("com_orcamentos").update({ status: "expirado" }).eq("id", a.id).eq("status", a.status).select("id");
      if (mudou?.length) await db.from("com_eventos").insert({ orcamento_id: a.id, tipo: "expirado", descricao: "Proposta expirou (prazo de validade terminou)" });
    }

    let aprovacao: PropostaPublica["aprovacao"] = null;
    if (estado === "aprovada") {
      const { data: ap } = await db.from("com_aprovacoes").select("nome_informado, criado_em, versao").eq("orcamento_id", a.id).order("criado_em", { ascending: false }).limit(1).maybeSingle();
      const r = ap as { nome_informado: string; criado_em: string; versao: number } | null;
      aprovacao = r ? { nome: r.nome_informado, em: r.criado_em, versao: r.versao } : { nome: "", em: String(a.aprovado_em ?? ""), versao: a.versao_atual };
    }
    let ajuste_em: string | null = null;
    if (a.status === "alteracao_solicitada") {
      const { data: ev } = await db.from("com_eventos").select("criado_em").eq("orcamento_id", a.id).eq("tipo", "alteracao_solicitada").order("criado_em", { ascending: false }).limit(1).maybeSingle();
      ajuste_em = (ev as { criado_em?: string } | null)?.criado_em ?? null;
    }

    const s = (v: unknown) => (v == null || v === "" ? null : String(v));
    const p: PropostaPublica = {
      token: a.token, numero: a.numero, versao: dados.versao || a.versao_atual, estado,
      titulo: s(o.titulo),
      cliente: { nome: s(o.contato_nome), empresa: s(o.contato_empresa), cidade: s(o.contato_cidade) },
      emitido_em: s(o.emitido_em ?? a.enviado_em), validade: s(o.validade),
      apresentacao: s(o.apresentacao), observacoes: s(o.observacoes), prazo: s(o.prazo_texto), pagamento: s(o.condicoes_pagamento),
      entrada_pct: Number(o.entrada_pct ?? 50), condicoes: ((o.condicoes as string[]) ?? []).filter(Boolean),
      itens: dados.itens.map((i, k) => ({
        tipo: i.tipo, nome: i.nome, descricao: i.descricao ?? null, entregaveis: i.entregaveis ?? [], componentes: i.componentes ?? [],
        tipo_preco: i.tipo_preco, quantidade: i.quantidade, unit: i.preco_unit_centavos, original: i.preco_original_centavos,
        desconto: i.desconto_centavos ?? 0, total: dados.tot.linhas[k]?.total ?? 0,
      })),
      tot: dados.tot, aprovacao, ajuste_em, empresa: emp, previa,
    };
    return <PropostaCliente p={p} />;
  } catch (e) {
    console.error("[proposta]", e);
    return <Indisponivel titulo="Não foi possível abrir agora" texto="Tente de novo em alguns minutos. Se continuar, fale com a gente." empresa={empresa} />;
  }
}
