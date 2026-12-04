// components/comercial/SeloStatus.tsx — Selo discreto de status do orçamento
import { STATUS, type StatusOrc, vencido } from "@/lib/orcamento";

export function SeloStatus({ s, validade }: { s: StatusOrc; validade?: string | null }) {
  const st = vencido(validade ?? null, s) ? STATUS.expirado : STATUS[s] ?? STATUS.rascunho;
  return <span className="com-status" style={{ color: st.cor, background: st.fundo }}>{st.rotulo}</span>;
}
