// app/(dashboard)/comercial/layout.tsx — Central Comercial (cabeçalho e abas)
import "./comercial.css";
import { ComercialShell } from "@/components/comercial/ComercialShell";

export default function ComercialLayout({ children }: { children: React.ReactNode }) {
  return <ComercialShell>{children}</ComercialShell>;
}
