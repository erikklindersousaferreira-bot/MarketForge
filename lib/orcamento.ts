// lib/orcamento.ts — Tipos, status e cálculo de orçamentos (usado no navegador e no servidor).
// Todos os valores em centavos inteiros.

export type StatusOrc =
  | "rascunho" | "solicitacao" | "em_analise" | "aguardando_envio" | "enviado" | "visualizado"
  | "negociacao" | "alteracao_solicitada" | "aprovado" | "recusado" | "expirado" | "cancelado" | "convertido";

export const STATUS: Record<StatusOrc, { rotulo: string; cor: string; fundo: string }> = {
  rascunho:             { rotulo: "Rascunho",              cor: "#52525b", fundo: "#f4f4f5" },
  solicitacao:          { rotulo: "Solicitação recebida",  cor: "#1d4ed8", fundo: "#eff6ff" },
  em_analise:           { rotulo: "Em análise",            cor: "#a16207", fundo: "#fefce8" },
  aguardando_envio:     { rotulo: "Aguardando envio",      cor: "#a16207", fundo: "#fefce8" },
  enviado:              { rotulo: "Enviado",               cor: "#1d4ed8", fundo: "#eff6ff" },
  visualizado:          { rotulo: "Visualizado",           cor: "#6d28d9", fundo: "#f5f3ff" },
  negociacao:           { rotulo: "Em negociação",         cor: "#c2410c", fundo: "#fff7ed" },
  alteracao_solicitada: { rotulo: "Alteração solicitada",  cor: "#c2410c", fundo: "#fff7ed" },
  aprovado:             { rotulo: "Aprovado",              cor: "#15803d", fundo: "#ecfdf3" },
  recusado:             { rotulo: "Recusado",              cor: "#b91c1c", fundo: "#fef2f2" },
  expirado:             { rotulo: "Expirado",              cor: "#71717a", fundo: "#f4f4f5" },
  cancelado:            { rotulo: "Cancelado",             cor: "#71717a", fundo: "#f4f4f5" },
  convertido:           { rotulo: "Convertido em projeto", cor: "#ffffff", fundo: "#101010" },
};

/** Colunas do kanban */
export const COLUNAS: { titulo: string; status: StatusOrc[] }[] = [
  { titulo: "Entrada", status: ["solicitacao", "rascunho", "em_analise", "aguardando_envio"] },
  { titulo: "Com o cliente", status: ["enviado", "visualizado", "negociacao", "alteracao_solicitada"] },
  { titulo: "Aprovados", status: ["aprovado", "convertido"] },
  { titulo: "Encerrados", status: ["recusado", "expirado", "cancelado"] },
];

/** Status em que a proposta já está com o cliente */
export const STATUS_ENVIADOS: StatusOrc[] = ["enviado", "visualizado", "negociacao", "alteracao_solicitada"];
/** Status em que o link público mostra a proposta (com versão emitida) */
export const STATUS_PUBLICOS: StatusOrc[] = ["enviado", "visualizado", "negociacao", "alteracao_solicitada", "aguardando_envio", "em_analise", "aprovado", "convertido", "expirado", "recusado"];
/** Status em que o cliente pode aprovar pelo link */
export const STATUS_APROVAVEIS: StatusOrc[] = ["enviado", "visualizado", "negociacao", "alteracao_solicitada"];
/** Status em que o orçamento não pode ser editado sem reabrir */
export const STATUS_TRAVADOS: StatusOrc[] = ["aprovado", "convertido", "cancelado", "recusado"];

export type TipoItem = "servico" | "pacote" | "personalizado";
export type TipoPrecoItem = "fixo" | "a_partir" | "sob_orcamento";

export type ItemOrc = {
  chave: string;
  tipo: TipoItem;
  servico_id: string | null;
  pacote_id: string | null;
  nome: string;
  descricao: string | null;
  entregaveis: string[];
  componentes: { nome: string; quantidade: number }[];
  tipo_preco: TipoPrecoItem;
  preco_unit_centavos: number | null;      // null = ainda sem valor (sob orçamento)
  preco_original_centavos: number | null;  // pacote: soma avulsa por unidade
  quantidade: number;
  desconto_centavos: number;               // desconto deste item (total da linha)
  aceita_desconto: boolean;                // entra na base do desconto geral
  condicoes?: string[];
};

export type Taxa = { descricao: string; tipo: "valor" | "percentual"; valor: number }; // valor: centavos ou %

export type Ajustes = {
  desconto_tipo: "valor" | "percentual";
  desconto_valor: number;      // centavos (valor) ou % (percentual)
  taxas: Taxa[];
  entrada_pct: number;
  verba_midia_centavos: number;
};

export type Totais = {
  linhas: { chave: string; bruto: number; total: number }[];
  subtotal: number;          // soma das linhas (já com desconto por item)
  economiaPacotes: number;   // informativa: já está embutida no preço dos pacotes
  descontoItens: number;
  baseDescontoGeral: number;
  descontoGeral: number;
  taxas: { descricao: string; valor: number }[];
  totalTaxas: number;
  total: number;             // remuneração da agência
  entrada: number;
  restante: number;
  verbaMidia: number;        // paga à parte, fora do total
  temSobOrcamento: boolean;  // há item sem valor
  temVariavel: boolean;      // há item "a partir de"
};

const int = (n: unknown) => (Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0);

export function calcularOrcamento(itens: ItemOrc[], a: Ajustes): Totais {
  let subtotal = 0, economia = 0, descItens = 0, baseGeral = 0;
  let temSob = false, temVar = false;
  const linhas = itens.map((it) => {
    const qtd = Math.max(1, int(it.quantidade));
    const unit = it.preco_unit_centavos == null ? null : Math.max(0, int(it.preco_unit_centavos));
    if (unit == null) temSob = true;
    if (it.tipo_preco === "a_partir") temVar = true;
    const bruto = (unit ?? 0) * qtd;
    const desc = Math.min(bruto, Math.max(0, int(it.desconto_centavos)));
    const total = bruto - desc;
    subtotal += total;
    descItens += desc;
    if (it.tipo === "pacote" && it.preco_original_centavos && unit != null && it.preco_original_centavos > unit) {
      economia += (it.preco_original_centavos - unit) * qtd;
    }
    // Desconto geral: só itens avulsos que aceitam desconto e ainda não têm desconto próprio.
    // Pacotes já são promocionais: nunca recebem desconto em cima.
    if (it.tipo !== "pacote" && it.aceita_desconto && desc === 0) baseGeral += total;
    return { chave: it.chave, bruto, total };
  });

  let descontoGeral = 0;
  if (a.desconto_tipo === "percentual") {
    const pct = Math.min(100, Math.max(0, Number(a.desconto_valor) || 0));
    descontoGeral = Math.round((baseGeral * pct) / 100);
  } else {
    descontoGeral = Math.min(baseGeral, Math.max(0, int(a.desconto_valor)));
  }

  const baseTaxas = subtotal - descontoGeral;
  const taxas = (a.taxas ?? []).filter((t) => t.descricao?.trim() || t.valor).map((t) => ({
    descricao: t.descricao?.trim() || "Taxa",
    valor: t.tipo === "percentual" ? Math.round((baseTaxas * Math.max(0, Number(t.valor) || 0)) / 100) : Math.max(0, int(t.valor)),
  }));
  const totalTaxas = taxas.reduce((s, t) => s + t.valor, 0);
  const total = Math.max(0, baseTaxas + totalTaxas);
  const pct = Math.min(100, Math.max(0, Number(a.entrada_pct) || 0));
  const entrada = Math.round((total * pct) / 100);

  return {
    linhas, subtotal, economiaPacotes: economia, descontoItens: descItens, baseDescontoGeral: baseGeral,
    descontoGeral, taxas, totalTaxas, total, entrada, restante: total - entrada,
    verbaMidia: Math.max(0, int(a.verba_midia_centavos)), temSobOrcamento: temSob, temVariavel: temVar,
  };
}

export const novaChave = () => Math.random().toString(36).slice(2, 10);

export function dataBR(iso: string | null | undefined, comHora = false): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return comHora
    ? d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR");
}

/** Data (AAAA-MM-DD) daqui a N dias, no fuso de Marabá */
export function hojeMais(dias: number): string {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function vencido(validade: string | null, status: StatusOrc): boolean {
  if (!validade) return false;
  if (!["enviado", "visualizado", "negociacao", "aguardando_envio", "alteracao_solicitada"].includes(status)) return false;
  return validade < hojeMais(0);
}

/** WhatsApp só com dígitos e com 55 na frente */
export function whatsDigitos(t: string | null | undefined): string {
  const d = (t ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}
