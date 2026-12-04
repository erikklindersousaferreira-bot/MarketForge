"use client";

// app/(dashboard)/comercial/solicitacoes/page.tsx — Pedidos feitos pelos clientes no catálogo público
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { reais } from "@/lib/comercial";
import { type StatusOrc, dataBR, whatsDigitos } from "@/lib/orcamento";
import { Icone } from "@/components/comercial/ui";
import { SeloStatus } from "@/components/comercial/SeloStatus";

type Sol = {
  id: string; numero: string; status: StatusOrc; contato_nome: string | null; contato_empresa: string | null; contato_whatsapp: string | null;
  contato_cidade: string | null; total_centavos: number; tem_sob_orcamento: boolean; criado_em: string; utm: Record<string, string> | null; validade: string | null;
};

export default function SolicitacoesPage() {
  const router = useRouter();
  const [lista, setLista] = useState<Sol[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [so, setSo] = useState<"novas" | "todas">("novas");

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("com_orcamentos")
        .select("id, numero, status, contato_nome, contato_empresa, contato_whatsapp, contato_cidade, total_centavos, tem_sob_orcamento, criado_em, utm, validade")
        .eq("origem", "catalogo").order("criado_em", { ascending: false }).limit(300);
      setLista((data ?? []) as Sol[]);
      setCarregando(false);
    })();
  }, []);

  const filtradas = so === "novas" ? lista.filter((s) => s.status === "solicitacao") : lista;
  return (
    <div>
      <div className="com-barra">
        <div className="com-segmento">
          <button className={so === "novas" ? "on" : ""} onClick={() => setSo("novas")}>Novas ({lista.filter((s) => s.status === "solicitacao").length})</button>
          <button className={so === "todas" ? "on" : ""} onClick={() => setSo("todas")}>Todas ({lista.length})</button>
        </div>
        <div style={{ flex: 1 }} />
        <Link href="/comercial/catalogo" className="com-btn borda"><Icone nome="vitrine" />Catálogo público</Link>
      </div>
      {carregando ? <div className="com-carregando"><div /><div /></div> : filtradas.length === 0 ? (
        <div className="com-lista"><div className="com-vazio"><Icone nome="caixa" /><b>{so === "novas" ? "Nenhuma solicitação nova" : "Nenhuma solicitação ainda"}</b>Quando um cliente montar um orçamento pelo catálogo, ele aparece aqui e você recebe uma notificação.</div></div>
      ) : (
        <div className="com-tabela-caixa" style={{ overflowX: "auto" }}>
          <table className="com-tabela">
            <thead><tr><th>Número</th><th>Cliente</th><th>Status</th><th className="esconde">Origem</th><th className="esconde">Recebida</th><th style={{ textAlign: "right" }}>Estimado</th><th /></tr></thead>
            <tbody>
              {filtradas.map((s) => (
                <tr key={s.id} onClick={() => router.push(`/comercial/orcamentos/${s.id}`)}>
                  <td className="num">{s.numero}</td>
                  <td><div style={{ fontWeight: 700 }}>{s.contato_empresa || s.contato_nome}</div><div className="sec">{[s.contato_empresa ? s.contato_nome : null, s.contato_cidade].filter(Boolean).join(" · ")}</div></td>
                  <td><SeloStatus s={s.status} validade={s.validade} /></td>
                  <td className="esconde sec">{s.utm?.utm_source ? `${s.utm.utm_source}${s.utm.utm_campaign ? ` / ${s.utm.utm_campaign}` : ""}` : "Direto"}</td>
                  <td className="esconde sec">{dataBR(s.criado_em, true)}</td>
                  <td className="valor">{reais(s.total_centavos)}{s.tem_sob_orcamento && <div className="sec">+ itens a orçar</div>}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {s.contato_whatsapp && <a className="com-icone-btn" title="Chamar no WhatsApp" href={`https://wa.me/${whatsDigitos(s.contato_whatsapp)}?text=${encodeURIComponent(`Olá, ${(s.contato_nome ?? "").split(" ")[0]}! Recebemos sua solicitação ${s.numero} pelo catálogo da MarketForge.`)}`} target="_blank" rel="noopener noreferrer"><Icone nome="mensagem" /></a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
