// lib/comercial.ts — Tipos, formatação e cálculos da Central Comercial.
// Valores SEMPRE em centavos (inteiros). Nada de preço fixo no código: tudo vem do banco.

export type TipoPreco = "fixo" | "a_partir" | "sob_orcamento";

export type Categoria = {
  id: string;
  slug: string;
  nome: string;
  descricao: string | null;
  icone: string;
  ordem: number;
  ativo: boolean;
};

export type Servico = {
  id: string;
  slug: string;
  categoria_id: string | null;
  subcategoria: string | null;
  nome: string;
  descricao_curta: string | null;
  descricao: string | null;
  tipo_preco: TipoPreco;
  preco_centavos: number | null;
  unidade: string;
  qtd_min: number;
  qtd_max: number | null;
  prazo: string | null;
  icone: string;
  imagem_url: string | null;
  beneficios: string[];
  entregaveis: string[];
  condicoes: string[];
  observacoes: string | null;
  ordem: number;
  ativo: boolean;
  publico: boolean;
  destaque: boolean;
  aceita_desconto: boolean;
  arquivado_em: string | null;
};

export type PacoteItem = {
  id?: string;
  pacote_id?: string;
  servico_id: string | null;
  descricao: string | null;
  quantidade: number;
  ordem: number;
};

export type Pacote = {
  id: string;
  slug: string;
  categoria_id: string | null;
  nome: string;
  descricao: string | null;
  publico_alvo: string | null;
  tipo_preco: "fixo" | "a_partir";
  preco_centavos: number;
  imagem_url: string | null;
  beneficios: string[];
  condicoes: string[];
  prazo: string | null;
  ordem: number;
  ativo: boolean;
  publico: boolean;
  destaque: boolean;
  premium: boolean;
  arquivado_em: string | null;
  itens?: PacoteItem[];
};

export type ConfigEmpresa = {
  nome: string; cnpj: string; email: string; whatsapp: string; whatsapp_texto: string;
  instagram: string; endereco: string; cidade: string;
};
export type ConfigCatalogo = { ativo: boolean; mostrar_precos: boolean; titulo: string; texto: string; capa_url: string };
export type ConfigPagamento = { entrada_pct: number; texto: string; validade_dias: number };
export type ConfigTaxas = { alteracao_extra_centavos: number; urgencia_pct: number; cancelamento_mesmo_dia_centavos: number };

/* ───────── formatação ───────── */

const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 12345 → "R$ 123,45" */
export function reais(centavos: number | null | undefined): string {
  return fmt.format((centavos ?? 0) / 100);
}

/** 12300 → "R$ 123" (sem centavos quando inteiro) */
export function reaisCurto(centavos: number | null | undefined): string {
  const v = (centavos ?? 0) / 100;
  return Number.isInteger(v) ? `R$ ${v.toLocaleString("pt-BR")}` : fmt.format(v);
}

/** "1.250,50" | "1250.5" | "R$ 80" → centavos (ou null se vazio/ inválido) */
export function paraCentavos(texto: string): number | null {
  const limpo = (texto || "").replace(/[R$\s]/g, "").trim();
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  const n = Number(normal);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** centavos → "1250,50" para preencher campos */
export function paraCampo(centavos: number | null | undefined): string {
  if (centavos == null) return "";
  return (centavos / 100).toFixed(2).replace(".", ",");
}

export function rotuloPreco(tipo: TipoPreco, centavos: number | null): string {
  if (tipo === "sob_orcamento" || centavos == null) return "Sob orçamento";
  if (tipo === "a_partir") return `A partir de ${reais(centavos)}`;
  return reais(centavos);
}

export const ROTULO_TIPO_PRECO: Record<TipoPreco, string> = {
  fixo: "Preço fixo",
  a_partir: "A partir de",
  sob_orcamento: "Sob orçamento",
};

export function slugify(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
}

/* ───────── pacotes ───────── */

export type AnalisePacote = {
  individualCentavos: number;   // soma dos serviços do cadastro, nos preços vigentes
  economiaCentavos: number;     // individual − preço do pacote
  economiaPct: number;          // 0–100
  vantajoso: boolean;           // economia > 0
  temVariavel: boolean;         // algum item "a partir de"
  temSobOrcamento: boolean;     // algum item sem preço
  servicosInativos: string[];   // itens apontando para serviço desativado/arquivado
};

/** Compara o preço do pacote com a soma dos serviços avulsos (preços atuais do cadastro). */
export function analisarPacote(pacote: Pick<Pacote, "preco_centavos">, itens: PacoteItem[], servicos: Map<string, Servico>): AnalisePacote {
  let individual = 0;
  let temVariavel = false;
  let temSobOrcamento = false;
  const inativos: string[] = [];
  for (const it of itens) {
    if (!it.servico_id) continue;
    const s = servicos.get(it.servico_id);
    if (!s) continue;
    if (!s.ativo || s.arquivado_em) inativos.push(s.nome);
    if (s.tipo_preco === "sob_orcamento" || s.preco_centavos == null) { temSobOrcamento = true; continue; }
    if (s.tipo_preco === "a_partir") temVariavel = true;
    individual += s.preco_centavos * Math.max(1, it.quantidade);
  }
  const economia = individual - pacote.preco_centavos;
  return {
    individualCentavos: individual,
    economiaCentavos: economia,
    economiaPct: individual > 0 ? Math.round((economia / individual) * 1000) / 10 : 0,
    vantajoso: economia > 0,
    temVariavel,
    temSobOrcamento,
    servicosInativos: inativos,
  };
}

/** Valor por unidade quando o pacote tem um único serviço (ex.: 10 flyers → R$ 40 cada). */
export function valorUnitarioPacote(pacote: Pick<Pacote, "preco_centavos">, itens: PacoteItem[]): { qtd: number; unitCentavos: number } | null {
  const comServico = itens.filter((i) => i.servico_id);
  if (comServico.length !== 1 || itens.some((i) => !i.servico_id)) return null;
  const qtd = comServico[0].quantidade;
  if (qtd < 2) return null;
  return { qtd, unitCentavos: Math.round(pacote.preco_centavos / qtd) };
}

/* ───────── ícones vetoriais (traço) usados no comercial ───────── */

export const ICONES_COMERCIAIS: Record<string, string> = {
  drone: '<circle cx="5" cy="5" r="2.6"/><circle cx="19" cy="5" r="2.6"/><circle cx="5" cy="19" r="2.6"/><circle cx="19" cy="19" r="2.6"/><path d="m7 7 2.6 2.6M17 7l-2.6 2.6M7 17l2.6-2.6M17 17l-2.6-2.6"/><rect x="9.4" y="9.4" width="5.2" height="5.2" rx="1.2"/>',
  video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  pincel: '<path d="m14.6 2.6 6.8 6.8-9.4 9.4H5.2v-6.8z"/><path d="m11.4 5.8 6.8 6.8"/><path d="M5.2 18.8 2 22"/>',
  megafone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  codigo: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  camadas: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  bandeira: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  globo: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  roteiro: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
  predio: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  play: '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
  tesoura: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  imagem: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  impressora: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  menu: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  pena: '<path d="M12 19 19 12l3 3-7 7z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="m2 2 7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
  paleta: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1a1.6 1.6 0 0 1 1.6-1.7h2c3 0 5.6-2.5 5.6-5.6C22 6 17.5 2 12 2z"/>',
  livro: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  alvo: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  mapa: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  instagram: '<rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  bussola: '<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  raio: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  estrela: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  pacote: '<path d="M16.5 9.4 7.5 4.2"/><path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
};

export const NOMES_ICONES = Object.keys(ICONES_COMERCIAIS);
