// lib/catalogo.ts — Tipos do catálogo público (somente o que pode ser mostrado ao cliente)

export type CatCategoria = { id: string; slug: string; nome: string; descricao: string | null; icone: string };

export type CatServico = {
  id: string; categoria_id: string | null; nome: string; descricao_curta: string | null; descricao: string | null;
  tipo_preco: "fixo" | "a_partir" | "sob_orcamento"; preco: number | null; unidade: string; prazo: string | null;
  icone: string; imagem_url: string | null; entregaveis: string[]; beneficios: string[]; condicoes: string[];
  destaque: boolean; qtd_min: number; qtd_max: number | null;
};

export type CatPacote = {
  id: string; categoria_id: string | null; nome: string; descricao: string | null; publico_alvo: string | null;
  tipo_preco: "fixo" | "a_partir"; preco: number | null; preco_original: number | null; economia: number; economia_pct: number;
  unitario: { qtd: number; valor: number } | null;
  componentes: { nome: string; qtd: number; servico_id: string | null }[];
  servicos: { id: string; qtd: number }[];
  beneficios: string[]; condicoes: string[]; prazo: string | null; destaque: boolean; premium: boolean; imagem_url: string | null;
};

export type CatPortfolio = { id: string; titulo: string; tipo: "imagem" | "video" | "link"; url: string; capa_url: string | null; servico_id: string | null; pacote_id: string | null };

export type CatalogoPublico = {
  ativo: boolean;
  mostrarPrecos: boolean;
  titulo: string;
  texto: string;
  capaUrl: string;
  empresa: { nome: string; whatsapp: string; whatsapp_texto: string; instagram: string; cidade: string; email: string };
  pagamento: { entrada_pct: number; texto: string };
  condicoes: string[];
  categorias: CatCategoria[];
  servicos: CatServico[];
  pacotes: CatPacote[];
  portfolio: CatPortfolio[];
};

/** Linha do carrinho guardada no navegador */
export type LinhaCarrinho = { tipo: "servico" | "pacote"; id: string; qtd: number };
