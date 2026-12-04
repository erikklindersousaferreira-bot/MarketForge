// lib/proposta.ts — Formato da proposta pública (o que vai para o navegador do cliente).
// Só campos que o cliente pode ver: nada de observações internas, ids ou custos.
import type { Totais } from "@/lib/orcamento";

/** aberta: pode aprovar · atualizando: equipe mexendo numa versão nova · vencida · aprovada · recusada */
export type EstadoProposta = "aberta" | "atualizando" | "vencida" | "aprovada" | "recusada";

export type PropItem = {
  tipo: "servico" | "pacote" | "personalizado";
  nome: string;
  descricao: string | null;
  entregaveis: string[];
  componentes: { nome: string; quantidade: number }[];
  tipo_preco: "fixo" | "a_partir" | "sob_orcamento";
  quantidade: number;
  unit: number | null;
  original: number | null;
  desconto: number;
  total: number;
};

export type PropostaPublica = {
  token: string;
  numero: string;
  versao: number;
  estado: EstadoProposta;
  titulo: string | null;
  cliente: { nome: string | null; empresa: string | null; cidade: string | null };
  emitido_em: string | null;
  validade: string | null;
  apresentacao: string | null;
  observacoes: string | null;
  prazo: string | null;
  pagamento: string | null;
  entrada_pct: number;
  condicoes: string[];
  itens: PropItem[];
  tot: Totais;
  aprovacao: { nome: string; em: string; versao: number } | null;
  ajuste_em: string | null;
  empresa: { nome: string; whatsapp: string; whatsapp_texto: string; email: string; instagram: string; cidade: string; cnpj: string };
  previa: boolean;
};
