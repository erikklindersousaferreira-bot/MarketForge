// lib/pdf/CatalogoPDF.tsx — PDF do catálogo completo, sempre com os preços atuais do banco
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { reais } from "@/lib/comercial";
import type { CatalogoPublico, CatServico } from "@/lib/catalogo";
import { COR, Cantos, Check, Rodape, Rotulo, s } from "./base";

export type DadosCatalogoPDF = { cat: CatalogoPublico; link: string; qr: string; logoBranca: Buffer; logoEscura: Buffer; capa: Buffer; topo: Buffer; ano: number };

const preco = (sv: CatServico, mostrar: boolean) =>
  sv.tipo_preco === "sob_orcamento" ? "Sob orçamento" : !mostrar || sv.preco == null ? "Consulte" : `${sv.tipo_preco === "a_partir" ? "A partir de " : ""}${reais(sv.preco)}`;

export function CatalogoPDF({ d }: { d: DadosCatalogoPDF }) {
  const { cat } = d;
  const emp = cat.empresa;
  return (
    <Document title={`Catálogo de serviços — ${emp.nome}`} author={emp.nome} creator={emp.nome} producer={emp.nome} language="pt-BR">
      {/* Capa */}
      <Page size="A4" style={{ fontFamily: "Manrope", backgroundColor: COR.preto, color: COR.branco, position: "relative" }}>
        <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" }}>
          <Image src={{ data: d.capa, format: "jpg" }} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </View>
        <Cantos inset={30} />
        <View style={{ position: "absolute", left: 50, top: 54, right: 50, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Image src={{ data: d.logoBranca, format: "png" }} style={{ width: 150 }} />
          <Text style={{ fontSize: 8, color: "rgba(255,255,255,0.7)", letterSpacing: 1.6, textTransform: "uppercase", fontWeight: 700 }}>{emp.cidade}</Text>
        </View>
        <View style={{ position: "absolute", left: 50, right: 50, bottom: 150 }}>
          <Rotulo cor={COR.lj2}>Catálogo de serviços {d.ano}</Rotulo>
          <Text style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1.4, lineHeight: 1.02 }}>Marketing,</Text>
          <Text style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1.4, lineHeight: 1.02 }}>audiovisual</Text>
          <Text style={{ fontSize: 44, fontWeight: 800, letterSpacing: -1.4, lineHeight: 1.02, color: COR.lj }}>e tecnologia.</Text>
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", marginTop: 16, lineHeight: 1.5, maxWidth: 380 }}>{cat.titulo}</Text>
        </View>
        <View style={{ position: "absolute", left: 50, right: 50, bottom: 60, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.15)", paddingTop: 12, flexDirection: "row", justifyContent: "space-between" }}>
          {["Produção audiovisual", "Design", "Marketing", "Tecnologia"].map((t) => (
            <Text key={t} style={{ fontSize: 7.5, letterSpacing: 1.3, textTransform: "uppercase", color: "rgba(255,255,255,0.65)", fontWeight: 700 }}>{t}</Text>
          ))}
        </View>
      </Page>

      {/* Conteúdo */}
      <Page size="A4" style={s.pagina}>
        <Rotulo>Apresentação</Rotulo>
        <Text style={s.h1}>Grandes projetos começam com as <Text style={{ color: COR.lj }}>escolhas certas.</Text></Text>
        {cat.texto && <Text style={[s.p, { marginTop: 10, fontSize: 11 }]}>{cat.texto}</Text>}
        <View style={{ marginTop: 18, flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1.2, borderTopColor: COR.preto }}>
          {cat.categorias.map((c, i) => {
            const n = cat.servicos.filter((x) => x.categoria_id === c.id).length + cat.pacotes.filter((x) => x.categoria_id === c.id).length;
            return (
              <View key={c.id} style={{ width: "50%", flexDirection: "row", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COR.linha, paddingRight: 10 }}>
                <Text style={{ width: 22, fontSize: 9, fontWeight: 800, color: COR.lj }}>{String(i + 1).padStart(2, "0")}</Text>
                <Text style={{ flex: 1, fontSize: 10, fontWeight: 700, color: COR.preto }}>{c.nome}</Text>
                <Text style={{ fontSize: 8.5, color: COR.cinza }}>{n} {n === 1 ? "opção" : "opções"}</Text>
              </View>
            );
          })}
        </View>
        {cat.pagamento.texto && (
          <View style={{ marginTop: 14, padding: 10, backgroundColor: COR.claro, borderRadius: 4, flexDirection: "row" }}>
            <Text style={{ fontSize: 9, color: COR.preto, fontWeight: 700 }}>Pagamento: </Text>
            <Text style={{ fontSize: 9, color: "#4A4A4F" }}>{cat.pagamento.texto}. Valores atualizados em {new Date().toLocaleDateString("pt-BR")}.</Text>
          </View>
        )}

        {cat.categorias.map((c, ci) => {
          const servs = cat.servicos.filter((x) => x.categoria_id === c.id);
          const pacs = cat.pacotes.filter((x) => x.categoria_id === c.id);
          if (!servs.length && !pacs.length) return null;
          const linhaServ = (sv: (typeof servs)[number]) => (
            <View key={sv.id} wrap={false} style={{ flexDirection: "row", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: COR.linha }}>
              <View style={{ flex: 1, paddingRight: 14 }}>
                <Text style={s.h3}>{sv.nome}</Text>
                {sv.descricao_curta && <Text style={{ fontSize: 8.8, color: "#55555A", marginTop: 2 }}>{sv.descricao_curta}</Text>}
                {sv.entregaveis.length > 0 && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
                    {sv.entregaveis.slice(0, 4).map((e, n) => (
                      <View key={n} style={{ flexDirection: "row", width: "50%", paddingRight: 6, marginBottom: 1.5 }}><Check tam={6} /><Text style={{ fontSize: 8, color: "#55555A", flex: 1 }}>{e}</Text></View>
                    ))}
                  </View>
                )}
              </View>
              <View style={{ width: 120, alignItems: "flex-end" }}>
                <Text style={{ fontSize: sv.tipo_preco === "fixo" ? 12 : 9.5, fontWeight: 800, color: sv.tipo_preco === "fixo" ? COR.preto : COR.lj, textAlign: "right" }}>{preco(sv, cat.mostrarPrecos)}</Text>
                {sv.tipo_preco !== "sob_orcamento" && cat.mostrarPrecos && <Text style={{ fontSize: 7.5, color: COR.cinza, marginTop: 1 }}>por {sv.unidade}</Text>}
                {sv.prazo && <Text style={{ fontSize: 7.5, color: COR.cinza, marginTop: 1, textAlign: "right" }}>{sv.prazo}</Text>}
              </View>
            </View>
          );
          const cardPac = (p: (typeof pacs)[number]) => (
                    <View key={p.id} wrap={false} style={{ flexDirection: "row", padding: 10, marginBottom: 6, borderRadius: 5, backgroundColor: p.premium ? COR.preto : COR.claro, position: "relative", overflow: "hidden" }}>
                      {p.premium && <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" }}><Image src={{ data: d.topo, format: "jpg" }} style={{ width: 520, height: 320, objectFit: "cover", opacity: 0.7 }} /></View>}
                      <View style={{ flex: 1, paddingRight: 12 }}>
                        <Text style={{ fontSize: 10.5, fontWeight: 800, color: p.premium ? COR.branco : COR.preto }}>{p.nome}</Text>
                        {p.publico_alvo && <Text style={{ fontSize: 8, color: p.premium ? "rgba(255,255,255,0.6)" : COR.cinza, marginTop: 1 }}>{p.publico_alvo}</Text>}
                        <Text style={{ fontSize: 8.3, color: p.premium ? "rgba(255,255,255,0.85)" : "#4A4A4F", marginTop: 4, lineHeight: 1.5 }}>
                          {p.componentes.map((x) => `${x.servico_id ? `${x.qtd}× ` : ""}${x.nome}`).join("  ·  ")}
                        </Text>
                      </View>
                      <View style={{ width: 130, alignItems: "flex-end", justifyContent: "center" }}>
                        {cat.mostrarPrecos && p.preco != null ? <>
                          {p.preco_original && <Text style={{ fontSize: 8, color: p.premium ? "rgba(255,255,255,0.5)" : COR.cinza, textDecoration: "line-through" }}>{reais(p.preco_original)}</Text>}
                          <Text style={{ fontSize: 13.5, fontWeight: 800, color: COR.lj }}>{p.tipo_preco === "a_partir" ? "A partir de " : ""}{reais(p.preco)}</Text>
                          {p.economia > 0 && <Text style={{ fontSize: 7.8, fontWeight: 800, color: p.premium ? "#4ADE80" : COR.verde, marginTop: 1 }}>Economia de {reais(p.economia)} ({p.economia_pct.toLocaleString("pt-BR")}%)</Text>}
                          {p.unitario && <Text style={{ fontSize: 7.5, color: p.premium ? "rgba(255,255,255,0.55)" : COR.cinza }}>{reais(p.unitario.valor)} por unidade</Text>}
                        </> : <Text style={{ fontSize: 9.5, fontWeight: 800, color: COR.lj }}>Consulte</Text>}
                      </View>
                    </View>
          );
          const rotuloPac = <Text style={[s.rotulo, { color: COR.preto, marginBottom: 6, marginTop: servs.length ? 12 : 10 }]}>Pacotes com economia</Text>;
          return (
            <View key={c.id} style={{ marginTop: 28 }}>
              <View wrap={false}>
                <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", borderBottomWidth: 1.2, borderBottomColor: COR.preto, paddingBottom: 6 }}>
                  <View>
                    <Text style={[s.rotulo, { marginBottom: 3 }]}>{String(ci + 1).padStart(2, "0")}</Text>
                    <Text style={s.h2}>{c.nome}</Text>
                  </View>
                  {c.descricao && <Text style={{ fontSize: 8.5, color: COR.cinza, maxWidth: 230, textAlign: "right" }}>{c.descricao}</Text>}
                </View>
                {servs.length ? linhaServ(servs[0]) : <>{rotuloPac}{cardPac(pacs[0])}</>}
              </View>
              {servs.slice(1).map(linhaServ)}
              {servs.length > 0 && pacs.length > 0 && <View wrap={false}>{rotuloPac}{cardPac(pacs[0])}</View>}
              {pacs.slice(1).map(cardPac)}
            </View>
          );
        })}

        {/* Condições */}
        {cat.condicoes.length > 0 && (
          <View style={{ marginTop: 28 }}>
            {cat.condicoes.map((c, n) => {
              const item = (
                <View key={n} wrap={false} style={{ flexDirection: "row", marginBottom: 4 }}>
                  <View style={{ width: 6, height: 1.2, backgroundColor: COR.lj, marginTop: 6, marginRight: 7 }} />
                  <Text style={{ fontSize: 9, color: "#4A4A4F", flex: 1, lineHeight: 1.5 }}>{c}</Text>
                </View>
              );
              return n > 0 ? item : (
                <View key={n} wrap={false}>
                  <Rotulo>Condições comerciais</Rotulo>
                  <Text style={[s.h2, { marginBottom: 8 }]}>Como trabalhamos</Text>
                  {item}
                </View>
              );
            })}
          </View>
        )}

        {/* Contato */}
        <View wrap={false} style={{ marginTop: 26, backgroundColor: COR.preto, borderRadius: 6, padding: 20, flexDirection: "row", position: "relative", overflow: "hidden" }}>
          <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" }}><Image src={{ data: d.topo, format: "jpg" }} style={{ width: 520, height: 320, objectFit: "cover", opacity: 0.75 }} /></View>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: 800, color: COR.branco, letterSpacing: -0.4, lineHeight: 1.15 }}>Monte seu orçamento <Text style={{ color: COR.lj }}>em poucos minutos.</Text></Text>
            <Text style={{ fontSize: 9, color: "rgba(255,255,255,0.7)", marginTop: 6, lineHeight: 1.5 }}>Escolha os serviços no catálogo online e receba o valor na hora. Ou fale direto com a equipe.</Text>
            <Text style={{ fontSize: 9, color: COR.lj2, marginTop: 8, fontWeight: 700 }}>{d.link}</Text>
            <Text style={{ fontSize: 8.5, color: "rgba(255,255,255,0.75)", marginTop: 6 }}>{[emp.whatsapp_texto && `WhatsApp ${emp.whatsapp_texto}`, emp.email, emp.instagram].filter(Boolean).join("  ·  ")}</Text>
          </View>
          <View style={{ backgroundColor: COR.branco, padding: 6, borderRadius: 4, alignSelf: "center" }}>
            <Image src={d.qr} style={{ width: 80, height: 80 }} />
          </View>
        </View>

        <Rodape esquerda={`${emp.nome} · Catálogo de serviços`} />
      </Page>
    </Document>
  );
}
