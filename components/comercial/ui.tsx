"use client";

// components/comercial/ui.tsx — Peças visuais reutilizadas na Central Comercial
import { useCallback, useEffect, useRef, useState } from "react";
import { ICONES_COMERCIAIS } from "@/lib/comercial";
import { supabase } from "@/lib/supabase";
import { comprimirImagem } from "@/lib/imagem";

/* Ícones de interface (traço) */
const UI: Record<string, string> = {
  busca: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.5-4.5"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  editar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  duplicar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M9.9 4.2A9.9 9.9 0 0 1 12 4c6.5 0 10 8 10 8a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6"/><path d="m2 2 20 20"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  arquivo: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  restaurar: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  cima: '<path d="m18 15-6-6-6 6"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alerta: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4.5M12 8h.01"/>',
  lixeira: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  grafico: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-6"/>',
  documento: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  vitrine: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9h18v1.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13.2V21h14v-7.8"/>',
  caixa: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
  painel: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  etiqueta: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  link: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  mensagem: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  sacola: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
};

export function Icone({ nome, className = "ic", style }: { nome: string; className?: string; style?: React.CSSProperties }) {
  const d = ICONES_COMERCIAIS[nome] ?? UI[nome] ?? ICONES_COMERCIAIS.estrela;
  return <svg className={className} style={style} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}

export function Chave({ ligado, onChange, titulo, texto, disabled }: { ligado: boolean; onChange: (v: boolean) => void; titulo: string; texto?: string; disabled?: boolean }) {
  return (
    <button type="button" className={`com-chave${ligado ? " on" : ""}`} onClick={() => !disabled && onChange(!ligado)} aria-pressed={ligado} disabled={disabled}>
      <span className="trilho" />
      <span><b>{titulo}</b>{texto && <small>{texto}</small>}</span>
    </button>
  );
}

/** Mensagem curta no rodapé da tela */
export function useToast() {
  const [msg, setMsg] = useState<{ texto: string; erro?: boolean } | null>(null);
  const tempo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mostrar = useCallback((texto: string, erro = false) => {
    setMsg({ texto, erro });
    if (tempo.current) clearTimeout(tempo.current);
    tempo.current = setTimeout(() => setMsg(null), erro ? 5000 : 2600);
  }, []);
  const Toast = () => msg ? (
    <div className={`com-toast${msg.erro ? " erro" : ""}`} role="status"><Icone nome={msg.erro ? "alerta" : "check"} />{msg.texto}</div>
  ) : null;
  return { mostrar, Toast };
}

/** Gaveta lateral (editor) */
export function Gaveta({ titulo, subtitulo, aberto, onFechar, children, rodape }: {
  titulo: string; subtitulo?: string; aberto: boolean; onFechar: () => void; children: React.ReactNode; rodape: React.ReactNode;
}) {
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    document.addEventListener("keydown", esc);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = antes; };
  }, [aberto, onFechar]);
  if (!aberto) return null;
  return (
    <div className="com-overlay com" onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }}>
      <div className="com-gaveta" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="com-gaveta-cab">
          <div>
            {subtitulo && <div className="com-rotulo">{subtitulo}</div>}
            <h2>{titulo}</h2>
          </div>
          <button className="com-btn vidro mini" onClick={onFechar} aria-label="Fechar"><Icone nome="fechar" /></button>
        </div>
        <div className="com-gaveta-corpo">{children}</div>
        <div className="com-gaveta-pe">{rodape}</div>
      </div>
    </div>
  );
}

/** Campo de valor em reais (o texto é convertido para centavos fora daqui) */
export function CampoDinheiro({ valor, onChange, placeholder = "0,00", disabled }: { valor: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean }) {
  return (
    <div className="com-dinheiro">
      <span>R$</span>
      <input inputMode="decimal" value={valor} placeholder={placeholder} disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ""))} />
    </div>
  );
}

/** Envio de imagem (comprimida no navegador) para o Storage "logos" */
export function UploadImagem({ url, pasta, onChange }: { url: string | null; pasta: string; onChange: (u: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arq = e.target.files?.[0]; e.target.value = "";
    if (!arq) return;
    setErro(""); setEnviando(true);
    try {
      const { blob, tipo, extensao } = await comprimirImagem(arq, { tamanhoMax: 1400, qualidade: 0.82, quadrado: false });
      const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extensao}`;
      const { error } = await supabase.storage.from("logos").upload(caminho, blob, { contentType: tipo, cacheControl: "31536000" });
      if (error) throw new Error(error.message);
      onChange(supabase.storage.from("logos").getPublicUrl(caminho).data.publicUrl);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível enviar a imagem.");
    } finally { setEnviando(false); }
  }
  return (
    <div className="com-imagem">
      <div className="previa" style={url ? { backgroundImage: `url('${url}')`, borderStyle: "solid" } : undefined}>{!url && <Icone nome="imagem" />}</div>
      <div style={{ display: "grid", gap: ".4rem" }}>
        <div style={{ display: "flex", gap: ".4rem", flexWrap: "wrap" }}>
          <button type="button" className="com-btn borda mini" onClick={() => input.current?.click()} disabled={enviando}>
            <Icone nome="upload" />{enviando ? "Enviando..." : url ? "Trocar imagem" : "Enviar imagem"}
          </button>
          {url && <button type="button" className="com-btn borda mini" onClick={() => onChange(null)}>Remover</button>}
        </div>
        <small style={{ fontSize: ".74rem", color: erro ? "#dc2626" : "#a1a1aa" }}>{erro || "Use apenas fotos reais de trabalhos da MarketForge."}</small>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={escolher} />
    </div>
  );
}

/** Linhas de texto <-> textarea (uma por linha) */
export const linhasParaTexto = (l: string[] | null | undefined) => (l ?? []).join("\n");
export const textoParaLinhas = (t: string) => t.split("\n").map((s) => s.trim()).filter(Boolean);
