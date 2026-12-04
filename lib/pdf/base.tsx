// lib/pdf/base.tsx — Base visual dos PDFs comerciais (fontes, cores e peças comuns). SOMENTE no servidor.
import fs from "fs";
import path from "path";
import QRCode from "qrcode";
import { Font, StyleSheet, Text, View, Image } from "@react-pdf/renderer";

const PUB = path.join(process.cwd(), "public");
let registrado = false;

export function registrarFontes() {
  if (registrado) return;
  const f = (n: string) => path.join(PUB, "comercial", "fontes", n);
  Font.register({
    family: "Manrope",
    fonts: [
      { src: f("Manrope_400Regular.ttf"), fontWeight: 400 },
      { src: f("Manrope_500Medium.ttf"), fontWeight: 500 },
      { src: f("Manrope_700Bold.ttf"), fontWeight: 700 },
      { src: f("Manrope_800ExtraBold.ttf"), fontWeight: 800 },
    ],
  });
  Font.registerHyphenationCallback((p) => [p]); // não quebra palavras com hífen
  registrado = true;
}

export function arquivo(rel: string): Buffer {
  return fs.readFileSync(path.join(PUB, rel));
}

export async function qrPng(texto: string): Promise<string> {
  return QRCode.toDataURL(texto, { margin: 0, width: 360, color: { dark: "#101010", light: "#FFFFFF" }, errorCorrectionLevel: "M" });
}

export const COR = { preto: "#101010", preto2: "#1B1B1B", lj: "#FF6B00", lj2: "#FF8A24", branco: "#FFFFFF", claro: "#F5F5F5", cinza: "#777777", linha: "#E6E6E8", texto: "#2B2B2E", verde: "#15803D" };

export const s = StyleSheet.create({
  pagina: { fontFamily: "Manrope", fontSize: 10, color: COR.texto, paddingTop: 46, paddingBottom: 58, paddingHorizontal: 46, backgroundColor: COR.branco, lineHeight: 1.45 },
  rotulo: { fontSize: 7.5, fontWeight: 800, letterSpacing: 1.6, textTransform: "uppercase", color: COR.lj },
  h1: { fontSize: 24, fontWeight: 800, color: COR.preto, letterSpacing: -0.6, lineHeight: 1.1 },
  h2: { fontSize: 16, fontWeight: 800, color: COR.preto, letterSpacing: -0.3, lineHeight: 1.15 },
  h3: { fontSize: 11.5, fontWeight: 800, color: COR.preto },
  p: { fontSize: 10, color: "#4A4A4F", lineHeight: 1.55 },
  pequeno: { fontSize: 8, color: COR.cinza },
  linha: { height: 1, backgroundColor: COR.linha },
  rodape: { position: "absolute", left: 46, right: 46, bottom: 24, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: COR.cinza, letterSpacing: 0.6, textTransform: "uppercase" },
});

export function Rotulo({ children, cor = COR.lj }: { children: React.ReactNode; cor?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
      <View style={{ width: 16, height: 1.2, backgroundColor: COR.lj, marginRight: 6 }} />
      <Text style={[s.rotulo, { color: cor }]}>{children}</Text>
    </View>
  );
}

export function Check({ cor = COR.lj, tam = 7 }: { cor?: string; tam?: number }) {
  // marca simples (dois traços), desenhada com Views para não depender de fonte de ícones
  return (
    <View style={{ width: tam + 4, height: tam + 2, marginRight: 5, marginTop: 2 }}>
      <View style={{ position: "absolute", left: 0.5, top: tam * 0.45, width: tam * 0.42, height: 1.4, backgroundColor: cor, transform: "rotate(45deg)" }} />
      <View style={{ position: "absolute", left: tam * 0.25, top: tam * 0.32, width: tam * 0.85, height: 1.4, backgroundColor: cor, transform: "rotate(-50deg)" }} />
    </View>
  );
}

export function Rodape({ esquerda }: { esquerda: string }) {
  return (
    <View style={s.rodape} fixed>
      <Text>{esquerda}</Text>
      <Text render={({ pageNumber, totalPages }) => `${String(pageNumber).padStart(2, "0")} / ${String(totalPages).padStart(2, "0")}`} />
    </View>
  );
}

export function Cantos({ cor = "rgba(255,255,255,0.45)", inset = 14 }: { cor?: string; inset?: number }) {
  const b = { position: "absolute" as const, width: 14, height: 14, borderColor: cor };
  return <>
    <View style={[b, { left: inset, top: inset, borderLeftWidth: 1, borderTopWidth: 1 }]} />
    <View style={[b, { right: inset, top: inset, borderRightWidth: 1, borderTopWidth: 1 }]} />
    <View style={[b, { left: inset, bottom: inset, borderLeftWidth: 1, borderBottomWidth: 1 }]} />
    <View style={[b, { right: inset, bottom: inset, borderRightWidth: 1, borderBottomWidth: 1 }]} />
  </>;
}

export { Image };
