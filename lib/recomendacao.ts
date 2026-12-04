// lib/recomendacao.ts — Sugestão de pacotes mais vantajosos (regras matemáticas, sem IA).
// Regras:
//  • só compara serviços AVULSOS do carrinho com a composição dos pacotes (quantidades certas);
//  • nunca conta o mesmo serviço duas vezes (as quantidades vão sendo consumidas);
//  • só sugere como "economia" quando o pacote sai mais barato que os mesmos itens avulsos, nos preços atuais;
//  • pacotes "a partir de" ou com serviço sem preço fixo ficam de fora da economia;
//  • serviços que não fazem parte do pacote continuam no carrinho;
//  • "upgrade" (pagar um pouco mais e levar um pacote maior) é sugestão separada e nunca chamada de economia.

export type PacoteRec = {
  id: string;
  nome: string;
  preco: number;                          // centavos
  tipo_preco: "fixo" | "a_partir";
  servicos: { id: string; qtd: number }[]; // só itens com serviço do cadastro
};
export type PrecoServico = { id: string; preco: number | null; tipo_preco: "fixo" | "a_partir" | "sob_orcamento"; nome: string };

export type Sugestao =
  | { tipo: "economia"; pacotes: { id: string; nome: string; vezes: number }[]; consumo: Record<string, number>; economia: number; valorAvulso: number; valorPacotes: number }
  | { tipo: "upgrade"; pacote: { id: string; nome: string }; consumo: Record<string, number>; extra: number; economiaNoPacote: number; faltam: { id: string; nome: string; qtd: number }[] };

function custoAvulso(p: PacoteRec, precos: Map<string, PrecoServico>): number | null {
  let soma = 0;
  for (const s of p.servicos) {
    const ps = precos.get(s.id);
    if (!ps || ps.tipo_preco !== "fixo" || ps.preco == null) return null;
    soma += ps.preco * s.qtd;
  }
  return soma;
}

/** Melhor combinação de pacotes que cabe nas quantidades avulsas do carrinho. */
export function sugerirEconomia(carrinho: Record<string, number>, pacotes: PacoteRec[], precos: Map<string, PrecoServico>): Sugestao | null {
  const candidatos = pacotes
    .filter((p) => p.tipo_preco === "fixo" && p.servicos.length > 0)
    .map((p) => ({ p, avulso: custoAvulso(p, precos) }))
    .filter((x): x is { p: PacoteRec; avulso: number } => x.avulso != null && x.avulso > x.p.preco)
    .slice(0, 60);
  if (!candidatos.length) return null;

  let melhor = { economia: 0, coberto: 0, escolhas: [] as { p: PacoteRec; avulso: number }[] };
  const cabe = (estoque: Record<string, number>, p: PacoteRec) => p.servicos.every((s) => (estoque[s.id] ?? 0) >= s.qtd);

  // busca em profundidade com poda (carrinhos são pequenos)
  let passos = 0;
  function buscar(inicio: number, estoque: Record<string, number>, escolhas: { p: PacoteRec; avulso: number }[], economia: number) {
    if (++passos > 20000) return;
    // desempate: mesma economia → a combinação que cobre mais itens do carrinho, e depois a com menos pacotes
    const coberto = escolhas.reduce((s, c) => s + c.avulso, 0);
    if (economia > melhor.economia || (economia === melhor.economia && economia > 0 &&
        (coberto > melhor.coberto || (coberto === melhor.coberto && escolhas.length < melhor.escolhas.length)))) {
      melhor = { economia, coberto, escolhas: [...escolhas] };
    }
    if (escolhas.length >= 6) return;
    for (let i = inicio; i < candidatos.length; i++) {
      const c = candidatos[i];
      if (!cabe(estoque, c.p)) continue;
      const novo = { ...estoque };
      for (const s of c.p.servicos) novo[s.id] -= s.qtd;
      escolhas.push(c);
      buscar(i, novo, escolhas, economia + (c.avulso - c.p.preco)); // i (não i+1): o mesmo pacote pode entrar mais de uma vez
      escolhas.pop();
    }
  }
  buscar(0, { ...carrinho }, [], 0);
  if (melhor.economia <= 0) return null;

  const consumo: Record<string, number> = {};
  const vezes = new Map<string, { id: string; nome: string; vezes: number }>();
  let valorAvulso = 0, valorPacotes = 0;
  for (const c of melhor.escolhas) {
    for (const s of c.p.servicos) consumo[s.id] = (consumo[s.id] ?? 0) + s.qtd;
    const v = vezes.get(c.p.id) ?? { id: c.p.id, nome: c.p.nome, vezes: 0 };
    v.vezes++; vezes.set(c.p.id, v);
    valorAvulso += c.avulso; valorPacotes += c.p.preco;
  }
  return { tipo: "economia", pacotes: [...vezes.values()], consumo, economia: melhor.economia, valorAvulso, valorPacotes };
}

/** Pacote que já contém boa parte do carrinho e, com pouco a mais, entrega itens extras. */
export function sugerirUpgrade(carrinho: Record<string, number>, pacotes: PacoteRec[], precos: Map<string, PrecoServico>): Sugestao | null {
  let melhor: Extract<Sugestao, { tipo: "upgrade" }> | null = null;
  for (const p of pacotes) {
    if (p.tipo_preco !== "fixo" || !p.servicos.length) continue;
    const avulsoTotal = custoAvulso(p, precos);
    if (avulsoTotal == null || avulsoTotal <= p.preco) continue;
    const consumo: Record<string, number> = {};
    let cobertoValor = 0;
    const faltam: { id: string; nome: string; qtd: number }[] = [];
    for (const s of p.servicos) {
      const tem = Math.min(carrinho[s.id] ?? 0, s.qtd);
      if (tem > 0) { consumo[s.id] = tem; cobertoValor += (precos.get(s.id)!.preco ?? 0) * tem; }
      if (tem < s.qtd) faltam.push({ id: s.id, nome: precos.get(s.id)?.nome ?? "", qtd: s.qtd - tem });
    }
    if (!faltam.length || cobertoValor === 0) continue;          // nada a acrescentar, ou nada em comum
    if (cobertoValor < avulsoTotal * 0.5) continue;              // precisa já ter pelo menos metade do pacote
    const extra = p.preco - cobertoValor;                         // pode ser 0 (mesmo valor) ou negativo (mais itens e ainda mais barato)
    if (extra > cobertoValor * 0.6) continue;                    // só sugere quando o acréscimo é pequeno
    if (!melhor || extra < melhor.extra) {
      melhor = { tipo: "upgrade", pacote: { id: p.id, nome: p.nome }, consumo, extra, economiaNoPacote: avulsoTotal - p.preco, faltam };
    }
  }
  return melhor;
}
