// lib/relatorio-comercial.ts — Cálculo dos números da Central Comercial (só dados reais, sem estimativa).
// Regra: os números de um período olham para os ORÇAMENTOS CRIADOS no período (coorte),
// assim a conversão compara a mesma base (enviados x aprovados dos mesmos orçamentos).
import type { StatusOrc } from "@/lib/orcamento";

export type OrcR = {
  id: string; numero: string; status: StatusOrc; origem: "interno" | "catalogo"; total_centavos: number;
  criado_em: string; enviado_em: string | null; visualizado_em: string | null; aprovado_em: string | null; convertido_em: string | null;
  utm: Record<string, string> | null; contato_nome: string | null; contato_empresa: string | null; versao_atual: number;
};
export type ItemR = { orcamento_id: string; nome: string; tipo: string; servico_id: string | null; pacote_id: string | null; quantidade: number; total_centavos: number };
export type AcessoR = { tipo: string; sessao: string | null; servico_id: string | null; pacote_id: string | null; utm: Record<string, string> | null; criado_em: string };

export type ChavePeriodo = "7d" | "30d" | "90d" | "mes" | "mes_passado" | "ano" | "tudo";
export const PERIODOS: { chave: ChavePeriodo; rotulo: string }[] = [
  { chave: "7d", rotulo: "7 dias" }, { chave: "30d", rotulo: "30 dias" }, { chave: "90d", rotulo: "90 dias" },
  { chave: "mes", rotulo: "Este mês" }, { chave: "mes_passado", rotulo: "Mês passado" }, { chave: "ano", rotulo: "Este ano" }, { chave: "tudo", rotulo: "Tudo" },
];

export type Periodo = { de: string | null; ate: string; agrupar: "dia" | "semana" | "mes" };

const FUSO = 3 * 3600_000; // Marabá: UTC-3, sem horário de verão
/** "2026-12-04" no horário local */
export const diaLocal = (iso: string | number | Date) => new Date(new Date(iso).getTime() - FUSO).toISOString().slice(0, 10);
/** meia-noite local de um dia "AAAA-MM-DD" em ISO (UTC) */
const inicioDia = (dia: string) => new Date(`${dia}T00:00:00-03:00`).toISOString();

export function periodo(chave: ChavePeriodo, agora = new Date()): Periodo {
  const hoje = diaLocal(agora);
  const [a, m] = hoje.split("-").map(Number);
  const menosDias = (n: number) => { const d = new Date(`${hoje}T12:00:00-03:00`); d.setUTCDate(d.getUTCDate() - n); return diaLocal(d); };
  const ate = agora.toISOString();
  switch (chave) {
    case "7d": return { de: inicioDia(menosDias(6)), ate, agrupar: "dia" };
    case "30d": return { de: inicioDia(menosDias(29)), ate, agrupar: "dia" };
    case "90d": return { de: inicioDia(menosDias(89)), ate, agrupar: "semana" };
    case "mes": return { de: inicioDia(`${a}-${String(m).padStart(2, "0")}-01`), ate, agrupar: "dia" };
    case "mes_passado": {
      const pa = m === 1 ? a - 1 : a, pm = m === 1 ? 12 : m - 1;
      return { de: inicioDia(`${pa}-${String(pm).padStart(2, "0")}-01`), ate: inicioDia(`${a}-${String(m).padStart(2, "0")}-01`), agrupar: "dia" };
    }
    case "ano": return { de: inicioDia(`${a}-01-01`), ate, agrupar: "mes" };
    default: return { de: null, ate, agrupar: "mes" };
  }
}

const noPeriodo = (iso: string | null, p: Periodo) => !!iso && (!p.de || iso >= p.de) && iso < p.ate;

export const ENVIADOS_OU_DEPOIS: StatusOrc[] = ["enviado", "visualizado", "negociacao", "alteracao_solicitada", "aprovado", "recusado", "expirado", "convertido"];
export const APROVADOS: StatusOrc[] = ["aprovado", "convertido"];
export const COM_CLIENTE: StatusOrc[] = ["enviado", "visualizado", "negociacao", "alteracao_solicitada"];

const foiEnviado = (o: OrcR) => !!o.enviado_em || o.versao_atual > 0 || ENVIADOS_OU_DEPOIS.includes(o.status);
const foiAprovado = (o: OrcR) => APROVADOS.includes(o.status);

/** Origem de marketing: utm_source do catálogo, ou "Direto" / "Interno" */
export function origemDe(o: OrcR): string {
  if (o.origem === "interno") return "Criado pela equipe";
  const s = (o.utm?.utm_source || o.utm?.source || "").trim().toLowerCase();
  if (!s) return "Catálogo (direto)";
  const nomes: Record<string, string> = { instagram: "Instagram", ig: "Instagram", facebook: "Facebook", fb: "Facebook", whatsapp: "WhatsApp", wa: "WhatsApp", google: "Google", pdf: "Catálogo em PDF", nfc: "Tag NFC", qr: "QR Code", qrcode: "QR Code" };
  return nomes[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
}

function chaveGrupo(iso: string, agrupar: Periodo["agrupar"]): string {
  const d = diaLocal(iso);
  if (agrupar === "dia") return d;
  if (agrupar === "mes") return d.slice(0, 7);
  // semana começando na segunda
  const dt = new Date(`${d}T12:00:00Z`);
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function rotuloGrupo(chave: string, agrupar: Periodo["agrupar"]): string {
  if (agrupar === "mes") { const [a, m] = chave.split("-"); return `${MESES[Number(m) - 1]}/${a.slice(2)}`; }
  const [, m, d] = chave.split("-");
  return agrupar === "semana" ? `sem. ${d}/${m}` : `${d}/${m}`;
}

/** Todas as chaves do período, para o gráfico não pular dias sem movimento */
function chavesDoPeriodo(p: Periodo, primeiro: string | null): string[] {
  const inicio = p.de ?? primeiro;
  if (!inicio) return [];
  const out: string[] = [];
  const fim = chaveGrupo(new Date(new Date(p.ate).getTime() - 1).toISOString(), p.agrupar);
  let k = chaveGrupo(inicio, p.agrupar);
  for (let i = 0; i < 400 && k <= fim; i++) {
    out.push(k);
    if (p.agrupar === "mes") { const [a, m] = k.split("-").map(Number); k = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`; }
    else { const dt = new Date(`${k}T12:00:00Z`); dt.setUTCDate(dt.getUTCDate() + (p.agrupar === "dia" ? 1 : 7)); k = dt.toISOString().slice(0, 10); }
  }
  return out;
}

const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export type Relatorio = ReturnType<typeof calcularRelatorio>;

export function calcularRelatorio(args: {
  orcs: OrcR[]; itens: ItemR[]; acessos: AcessoR[]; p: Periodo; origem: "todas" | "interno" | "catalogo";
  nomes?: Map<string, string>; agora?: Date;
}) {
  const { orcs, itens, acessos, p, origem } = args;
  const agora = args.agora ?? new Date();
  const base = orcs.filter((o) => noPeriodo(o.criado_em, p) && (origem === "todas" || o.origem === origem));
  const validos = base.filter((o) => o.status !== "cancelado");
  const enviados = validos.filter(foiEnviado);
  const aprovados = validos.filter(foiAprovado);
  const valorAprovado = aprovados.reduce((s, o) => s + (o.total_centavos || 0), 0);
  const diasAprov = aprovados.filter((o) => o.enviado_em && o.aprovado_em)
    .map((o) => Math.max(0, (new Date(o.aprovado_em!).getTime() - new Date(o.enviado_em!).getTime()) / 86400_000));
  const abertos = orcs.filter((o) => COM_CLIENTE.includes(o.status) && (origem === "todas" || o.origem === origem));

  // ── série no tempo ──
  const primeiro = orcs.length ? orcs.reduce((m, o) => (o.criado_em < m ? o.criado_em : m), orcs[0].criado_em) : null;
  const grupos = new Map(chavesDoPeriodo(p, primeiro).map((k) => [k, { chave: k, criados: 0, aprovados: 0, valorAprovado: 0 }]));
  for (const o of validos) {
    const g = grupos.get(chaveGrupo(o.criado_em, p.agrupar));
    if (!g) continue;
    g.criados++;
    if (foiAprovado(o)) { g.aprovados++; g.valorAprovado += o.total_centavos || 0; }
  }
  const serie = [...grupos.values()].map((g) => ({ ...g, rotulo: rotuloGrupo(g.chave, p.agrupar) }));

  // ── catálogo: sessões únicas ──
  const acPer = acessos.filter((a) => noPeriodo(a.criado_em, p));
  const sessoes = (tipo: string) => new Set(acPer.filter((a) => a.tipo === tipo).map((a) => a.sessao || a.criado_em)).size;
  const visitas = sessoes("catalogo_visita");
  const montaram = sessoes("item_adicionado");
  const cat = validos.filter((o) => o.origem === "catalogo");
  const funil = [
    { etapa: "Visitaram o catálogo", valor: visitas },
    { etapa: "Adicionaram itens", valor: montaram },
    { etapa: "Pediram orçamento", valor: cat.length },
    { etapa: "Receberam proposta", valor: cat.filter(foiEnviado).length },
    { etapa: "Aprovaram", valor: cat.filter(foiAprovado).length },
  ];

  // ── serviços e pacotes ──
  const idsBase = new Set(validos.map((o) => o.id));
  const idsAprov = new Set(aprovados.map((o) => o.id));
  const porItem = new Map<string, { nome: string; tipo: string; qtd: number; orcamentos: number; aprovados: number; valorAprovado: number }>();
  for (const i of itens) {
    if (!idsBase.has(i.orcamento_id)) continue;
    const k = i.servico_id || i.pacote_id || `p:${i.nome.toLowerCase()}`;
    const r = porItem.get(k) ?? { nome: args.nomes?.get(k) ?? i.nome, tipo: i.tipo, qtd: 0, orcamentos: 0, aprovados: 0, valorAprovado: 0 };
    r.qtd += i.quantidade; r.orcamentos++;
    if (idsAprov.has(i.orcamento_id)) { r.aprovados++; r.valorAprovado += i.total_centavos || 0; }
    porItem.set(k, r);
  }
  const itensRank = [...porItem.values()].sort((a, b) => b.orcamentos - a.orcamentos || b.valorAprovado - a.valorAprovado);

  const vistos = new Map<string, number>();
  for (const a of acPer) {
    if (a.tipo !== "item_visto" && a.tipo !== "item_adicionado") continue;
    const k = a.servico_id || a.pacote_id; if (!k) continue;
    vistos.set(k, (vistos.get(k) ?? 0) + 1);
  }
  const interesse = [...vistos.entries()].map(([k, n]) => ({ nome: args.nomes?.get(k) ?? "Item removido", n })).sort((a, b) => b.n - a.n);

  // ── origens ──
  const porOrigem = new Map<string, { origem: string; orcamentos: number; enviados: number; aprovados: number; valorAprovado: number }>();
  for (const o of validos) {
    const k = origemDe(o);
    const r = porOrigem.get(k) ?? { origem: k, orcamentos: 0, enviados: 0, aprovados: 0, valorAprovado: 0 };
    r.orcamentos++; if (foiEnviado(o)) r.enviados++;
    if (foiAprovado(o)) { r.aprovados++; r.valorAprovado += o.total_centavos || 0; }
    porOrigem.set(k, r);
  }
  const origens = [...porOrigem.values()].sort((a, b) => b.valorAprovado - a.valorAprovado || b.orcamentos - a.orcamentos);

  // ── por status ──
  const porStatus = new Map<StatusOrc, number>();
  for (const o of base) porStatus.set(o.status, (porStatus.get(o.status) ?? 0) + 1);

  // ── propostas paradas: com o cliente há 3+ dias sem resposta (independe do período) ──
  const parados = abertos
    .filter((o) => o.enviado_em && agora.getTime() - new Date(o.enviado_em).getTime() >= 3 * 86400_000)
    .map((o) => ({ ...o, dias: Math.floor((agora.getTime() - new Date(o.enviado_em!).getTime()) / 86400_000) }))
    .sort((a, b) => b.dias - a.dias);

  return {
    kpis: {
      criados: validos.length,
      enviados: enviados.length,
      aprovados: aprovados.length,
      recusados: validos.filter((o) => o.status === "recusado").length,
      valorAprovado,
      ticket: aprovados.length ? Math.round(valorAprovado / aprovados.length) : 0,
      conversao: enviados.length ? (aprovados.length / enviados.length) * 100 : null,
      diasAteAprovar: mediana(diasAprov),
      abertosQtd: abertos.length,
      abertosValor: abertos.reduce((s, o) => s + (o.total_centavos || 0), 0),
      visitas, solicitacoes: cat.length,
      cancelados: base.length - validos.length,
    },
    serie, funil, itensRank, interesse, origens,
    porStatus: [...porStatus.entries()].sort((a, b) => b[1] - a[1]),
    parados,
  };
}
