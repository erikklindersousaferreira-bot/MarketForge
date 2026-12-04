// lib/pdf/PropostaPDF.tsx — PDF da proposta comercial personalizada (A4, fundo branco, identidade MarketForge)
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { reais } from "@/lib/comercial";
import { dataBR, type Totais } from "@/lib/orcamento";
import { COR, Cantos, Check, Rodape, Rotulo, s } from "./base";

export type DadosProposta = {
  orc: {
    numero: string; titulo: string | null; contato_nome: string | null; contato_empresa: string | null; contato_cidade: string | null;
    apresentacao: string | null; observacoes: string | null; validade: string | null; prazo_texto: string | null; condicoes_pagamento: string | null;
    entrada_pct: number; condicoes: string[]; taxas: { descricao: string; tipo: string; valor: number }[]; verba_midia_centavos: number;
    subtotal_centavos: number; economia_centavos: number; desconto_centavos: number; taxas_centavos: number; total_centavos: number;
    tem_sob_orcamento: boolean; tem_preco_variavel: boolean; emitido_em: string; versao: number;
  };
  itens: {
    tipo: string; nome: string; descricao: string | null; entregaveis: string[]; componentes: { nome: string; quantidade: number }[];
    tipo_preco: string; preco_unit_centavos: number | null; preco_original_centavos: number | null; quantidade: number; desconto_centavos: number; total_centavos: number;
  }[];
  empresa: { nome: string; cnpj: string; email: string; whatsapp_texto: string; instagram: string; cidade: string; endereco: string };
  tot: Totais;
  link: string;
  qr: string;
  logoBranca: Buffer;
  topo: Buffer;
};

const precoItem = (i: DadosProposta["itens"][number]) =>
  i.preco_unit_centavos == null ? "A definir" : `${i.tipo_preco === "a_partir" ? "A partir de " : ""}${reais(i.preco_unit_centavos)}`;

export function PropostaPDF({ d }: { d: DadosProposta }) {
  const { orc, itens, empresa } = d;
  const t = d.tot;
  const entrada = t.entrada;
  const cliente = orc.contato_empresa || orc.contato_nome || "Cliente";
  const descontos = t.descontoGeral + t.descontoItens;
  const estimado = t.temVariavel || t.temSobOrcamento;

  return (
    <Document title={`Proposta ${orc.numero} — ${cliente}`} author={empresa.nome} creator={empresa.nome} producer={empresa.nome} language="pt-BR">
      <Page size="A4" style={s.pagina}>
        {/* Cabeçalho escuro */}
        <View style={{ marginTop: -46, marginHorizontal: -46, height: 250, backgroundColor: COR.preto, position: "relative", padding: 46, paddingTop: 40 }}>
          <Image src={{ data: d.topo, format: "jpg" }} style={{ position: "absolute", left: 0, top: 0, width: 595.28, height: 250, objectFit: "cover", opacity: 0.85 }} />
          <Cantos />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Image src={{ data: d.logoBranca, format: "png" }} style={{ width: 120 }} />
            <Text style={{ fontSize: 7.5, color: "rgba(255,255,255,0.65)", letterSpacing: 1.4, textTransform: "uppercase", fontWeight: 700 }}>{empresa.cidade}</Text>
          </View>
          <View style={{ marginTop: 40 }}>
            <Rotulo cor={COR.lj2}>Proposta comercial</Rotulo>
            <Text style={{ fontSize: 26, fontWeight: 800, color: COR.branco, letterSpacing: -0.7, lineHeight: 1.08 }}>{orc.titulo || `Proposta para ${cliente}`}</Text>
          </View>
          <View style={{ flexDirection: "row", marginTop: 22, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.14)", paddingTop: 12 }}>
            {[
              ["Cliente", cliente + (orc.contato_empresa && orc.contato_nome ? ` · ${orc.contato_nome}` : "")],
              ["Número", `${orc.numero}${orc.versao > 1 ? ` · v${orc.versao}` : ""}`],
              ["Emissão", dataBR(orc.emitido_em)],
              ["Validade", orc.validade ? dataBR(orc.validade) : "—"],
            ].map(([k, v], i) => (
              <View key={k} style={{ flex: i === 0 ? 2 : 1, paddingLeft: i ? 12 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: "rgba(255,255,255,0.14)" }}>
                <Text style={{ fontSize: 6.8, color: "rgba(255,255,255,0.55)", letterSpacing: 1.3, textTransform: "uppercase", fontWeight: 800 }}>{k}</Text>
                <Text style={{ fontSize: 9.5, color: COR.branco, fontWeight: 700, marginTop: 3 }}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Apresentação */}
        {orc.apresentacao && (
          <View style={{ marginTop: 26 }}>
            <Rotulo>Apresentação</Rotulo>
            <Text style={[s.p, { fontSize: 10.5, color: "#3A3A3F" }]}>{orc.apresentacao}</Text>
          </View>
        )}

        {/* Escopo */}
        <View style={{ marginTop: 24 }}>
          <Rotulo>Escopo dos serviços</Rotulo>
          <Text style={s.h2}>O que está incluso</Text>
          <View style={{ marginTop: 10, borderTopWidth: 1.2, borderTopColor: COR.preto }}>
            {itens.map((i, k) => (
              <View key={k} wrap={false} style={{ paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: COR.linha, flexDirection: "row" }}>
                <Text style={{ width: 26, fontSize: 9, fontWeight: 800, color: COR.lj }}>{String(k + 1).padStart(2, "0")}</Text>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={[s.h3, { flex: 1, paddingRight: 10 }]}>{i.quantidade > 1 ? `${i.quantidade}× ` : ""}{i.nome}{i.tipo === "pacote" ? "  " : ""}{i.tipo === "pacote" && <Text style={{ fontSize: 7, color: COR.lj, letterSpacing: 1 }}>PACOTE</Text>}</Text>
                  </View>
                  {i.descricao && <Text style={[s.p, { marginTop: 3, fontSize: 9.5 }]}>{i.descricao}</Text>}
                  {i.componentes.length > 0 && (
                    <View style={{ marginTop: 6, flexDirection: "row", flexWrap: "wrap" }}>
                      {i.componentes.map((c, n) => (
                        <View key={n} style={{ width: "50%", flexDirection: "row", marginBottom: 2.5, paddingRight: 8 }}>
                          <Text style={{ fontSize: 9, fontWeight: 800, color: COR.lj, width: 20 }}>{c.quantidade}×</Text>
                          <Text style={{ fontSize: 9, color: "#3A3A3F", flex: 1 }}>{c.nome}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {i.entregaveis.length > 0 && (
                    <View style={{ marginTop: 6, flexDirection: "row", flexWrap: "wrap" }}>
                      {i.entregaveis.slice(0, 8).map((e, n) => (
                        <View key={n} style={{ width: "50%", flexDirection: "row", marginBottom: 2.5, paddingRight: 8 }}>
                          <Check /><Text style={{ fontSize: 9, color: "#3A3A3F", flex: 1 }}>{e}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Demonstrativo financeiro */}
        <View style={{ marginTop: 26 }} wrap={false} minPresenceAhead={160}>
          <Rotulo>Investimento</Rotulo>
          <Text style={s.h2}>Demonstrativo financeiro</Text>
        </View>
        <View style={{ marginTop: 10 }}>
          <View style={{ flexDirection: "row", paddingBottom: 6, borderBottomWidth: 1.2, borderBottomColor: COR.preto }} fixed={false}>
            {[["Serviço ou pacote", 1, "left"], ["Qtd.", 0.25, "center"], ["Valor unitário", 0.55, "right"], ["Total", 0.55, "right"]].map(([t, f, a]) => (
              <Text key={t as string} style={{ flex: f as number, fontSize: 7, fontWeight: 800, letterSpacing: 1.1, textTransform: "uppercase", color: COR.cinza, textAlign: a as "left" }}>{t as string}</Text>
            ))}
          </View>
          {itens.map((i, k) => (
            <View key={k} wrap={false} style={{ flexDirection: "row", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: COR.linha, alignItems: "center" }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ fontSize: 9.5, fontWeight: 700, color: COR.preto }}>{i.nome}</Text>
                {i.tipo === "pacote" && i.preco_original_centavos ? <Text style={{ fontSize: 7.5, color: COR.verde, marginTop: 1 }}>Separado sairia {reais(i.preco_original_centavos * i.quantidade)}</Text> : null}
                {i.desconto_centavos > 0 ? <Text style={{ fontSize: 7.5, color: COR.cinza, marginTop: 1 }}>Desconto de {reais(i.desconto_centavos)} aplicado</Text> : null}
              </View>
              <Text style={{ flex: 0.25, fontSize: 9.5, textAlign: "center" }}>{i.quantidade}</Text>
              <Text style={{ flex: 0.55, fontSize: 9.5, textAlign: "right" }}>{precoItem(i)}</Text>
              <Text style={{ flex: 0.55, fontSize: 9.5, textAlign: "right", fontWeight: 800, color: COR.preto }}>{i.preco_unit_centavos == null ? "A definir" : reais(t.linhas[k]?.total ?? i.total_centavos)}</Text>
            </View>
          ))}

          <View wrap={false} style={{ flexDirection: "row", marginTop: 14 }}>
            <View style={{ flex: 1, paddingRight: 18 }}>
              <Linha k="Subtotal" v={reais(t.subtotal + t.descontoItens)} />
              {t.economiaPacotes > 0 && <Linha k="Economia com pacotes (já aplicada nos preços)" v={reais(t.economiaPacotes)} cor={COR.verde} />}
              {descontos > 0 && <Linha k="Descontos adicionais" v={`− ${reais(descontos)}`} />}
              {t.taxas.map((x, n) => <Linha key={n} k={x.descricao} v={`+ ${reais(x.valor)}`} />)}
              {t.verbaMidia > 0 && (
                <View style={{ marginTop: 8, padding: 8, backgroundColor: COR.claro, borderRadius: 4 }}>
                  <Text style={{ fontSize: 8.5, color: "#3A3A3F" }}>Investimento em anúncios: <Text style={{ fontWeight: 800 }}>{reais(t.verbaMidia)}</Text></Text>
                  <Text style={{ fontSize: 7.5, color: COR.cinza, marginTop: 2 }}>Pago pelo cliente direto à plataforma de anúncios. Não faz parte da remuneração da agência nem do total abaixo.</Text>
                </View>
              )}
            </View>
            <View style={{ width: 210, backgroundColor: COR.preto, borderRadius: 6, padding: 14, position: "relative", overflow: "hidden" }}>
              <Image src={{ data: d.topo, format: "jpg" }} style={{ position: "absolute", left: 0, top: 0, width: 210, height: 140, objectFit: "cover", opacity: 0.6 }} />
              <Text style={{ fontSize: 7, fontWeight: 800, letterSpacing: 1.4, textTransform: "uppercase", color: "rgba(255,255,255,0.6)" }}>{estimado ? "Investimento estimado" : "Investimento total"}</Text>
              <Text style={{ fontSize: 24, fontWeight: 800, color: COR.lj, letterSpacing: -0.6, marginTop: 3 }}>{reais(t.total)}</Text>
              <View style={{ flexDirection: "row", marginTop: 10 }}>
                <View style={{ flex: 1, padding: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", borderRadius: 4, marginRight: 4 }}>
                  <Text style={{ fontSize: 6.5, color: "rgba(255,255,255,0.55)", letterSpacing: 1, textTransform: "uppercase", fontWeight: 800 }}>Entrada {orc.entrada_pct}%</Text>
                  <Text style={{ fontSize: 10, color: COR.branco, fontWeight: 800, marginTop: 2 }}>{reais(entrada)}</Text>
                </View>
                <View style={{ flex: 1, padding: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", borderRadius: 4 }}>
                  <Text style={{ fontSize: 6.5, color: "rgba(255,255,255,0.55)", letterSpacing: 1, textTransform: "uppercase", fontWeight: 800 }}>Na entrega</Text>
                  <Text style={{ fontSize: 10, color: COR.branco, fontWeight: 800, marginTop: 2 }}>{reais(t.restante)}</Text>
                </View>
              </View>
            </View>
          </View>
          {t.temSobOrcamento && <Text style={[s.pequeno, { marginTop: 8, color: "#B45309" }]}>Há itens com valor a definir: o total acima é parcial e será confirmado pela equipe.</Text>}
          {t.temVariavel && <Text style={[s.pequeno, { marginTop: 4 }]}>Itens “a partir de” têm valor estimado, sujeito à confirmação do escopo.</Text>}
        </View>

        {/* Condições */}
        <View style={{ marginTop: 26 }} minPresenceAhead={120}>
          <Rotulo>Condições comerciais</Rotulo>
          <View style={{ flexDirection: "row", marginTop: 4, marginBottom: 10 }}>
            {orc.condicoes_pagamento && <Box k="Pagamento" v={orc.condicoes_pagamento} />}
            {orc.prazo_texto && <Box k="Prazo" v={orc.prazo_texto} />}
            {orc.validade && <Box k="Validade da proposta" v={dataBR(orc.validade)} />}
          </View>
          {(orc.condicoes ?? []).filter(Boolean).map((c, n) => (
            <View key={n} wrap={false} style={{ flexDirection: "row", marginBottom: 4 }}>
              <View style={{ width: 6, height: 1.2, backgroundColor: COR.lj, marginTop: 6, marginRight: 7 }} />
              <Text style={{ fontSize: 9, color: "#4A4A4F", flex: 1, lineHeight: 1.5 }}>{c}</Text>
            </View>
          ))}
          {orc.observacoes && <View style={{ marginTop: 10, padding: 10, borderLeftWidth: 2, borderLeftColor: COR.lj, backgroundColor: COR.claro }}><Text style={{ fontSize: 9, color: "#3A3A3F" }}>{orc.observacoes}</Text></View>}
        </View>

        {/* Encerramento */}
        <View wrap={false} style={{ marginTop: 26, borderTopWidth: 1.2, borderTopColor: COR.preto, paddingTop: 16, flexDirection: "row" }}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <Text style={[s.h2, { fontSize: 14 }]}>Vamos começar?</Text>
            <Text style={[s.p, { marginTop: 4 }]}>Consulte esta proposta online, aprove ou peça um ajuste pelo link ou pelo QR Code. A aprovação comercial não substitui a assinatura de contrato, quando houver.</Text>
            <Text style={{ fontSize: 8.5, color: COR.lj, marginTop: 8, fontWeight: 700 }}>{d.link}</Text>
            <View style={{ marginTop: 10 }}>
              <Text style={{ fontSize: 8.5, color: COR.preto, fontWeight: 700 }}>{empresa.nome}</Text>
              <Text style={s.pequeno}>{[empresa.whatsapp_texto && `WhatsApp ${empresa.whatsapp_texto}`, empresa.email, empresa.instagram].filter(Boolean).join("  ·  ")}</Text>
              <Text style={s.pequeno}>{[empresa.cnpj && `CNPJ ${empresa.cnpj}`, empresa.endereco, empresa.cidade].filter(Boolean).join("  ·  ")}</Text>
            </View>
          </View>
          <View style={{ alignItems: "center" }}>
            <Image src={d.qr} style={{ width: 86, height: 86 }} />
            <Text style={{ fontSize: 6.5, color: COR.cinza, marginTop: 4, letterSpacing: 0.8, textTransform: "uppercase" }}>Consultar e aprovar</Text>
          </View>
        </View>

        <Rodape esquerda={`${empresa.nome} · Proposta ${orc.numero}`} />
      </Page>
    </Document>
  );
}

function Linha({ k, v, cor }: { k: string; v: string; cor?: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3.5, borderBottomWidth: 1, borderBottomColor: "#F0F0F2" }}>
      <Text style={{ fontSize: 9, color: "#55555A" }}>{k}</Text>
      <Text style={{ fontSize: 9, fontWeight: 700, color: cor ?? COR.preto }}>{v}</Text>
    </View>
  );
}
function Box({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flex: 1, padding: 8, backgroundColor: COR.claro, borderRadius: 4, marginRight: 6 }}>
      <Text style={{ fontSize: 6.5, fontWeight: 800, letterSpacing: 1.1, textTransform: "uppercase", color: COR.cinza }}>{k}</Text>
      <Text style={{ fontSize: 9, fontWeight: 700, color: COR.preto, marginTop: 2 }}>{v}</Text>
    </View>
  );
}
