"use client";

// components/comercial/ComercialShell.tsx — Cabeçalho escuro e abas da Central Comercial
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone } from "./ui";

type Aba = { href: string; label: string; icone: string; pronta: boolean };

const ABAS: Aba[] = [
  { href: "/comercial", label: "Visão geral", icone: "painel", pronta: true },
  { href: "/comercial/orcamentos", label: "Orçamentos", icone: "documento", pronta: true },
  { href: "/comercial/servicos", label: "Serviços", icone: "etiqueta", pronta: true },
  { href: "/comercial/pacotes", label: "Pacotes e combos", icone: "pacote", pronta: true },
  { href: "/comercial/catalogo", label: "Catálogo público", icone: "vitrine", pronta: true },
  { href: "/comercial/solicitacoes", label: "Solicitações", icone: "caixa", pronta: true },
  { href: "/comercial/configuracoes", label: "Configurações", icone: "config", pronta: true },
  { href: "/comercial/relatorios", label: "Relatórios", icone: "grafico", pronta: true },
];

const TEXTOS: Record<string, { t: string; d: string }> = {
  "/comercial": { t: "Central <span>Comercial</span>", d: "Serviços, pacotes, orçamentos e propostas em um só lugar." },
  "/comercial/orcamentos": { t: "<span>Orçamentos</span> e propostas", d: "Monte, envie e acompanhe cada proposta até a aprovação." },
  "/comercial/catalogo": { t: "Catálogo <span>público</span>", d: "O link que o cliente abre para escolher os serviços e montar o orçamento." },
  "/comercial/solicitacoes": { t: "<span>Solicitações</span> do catálogo", d: "Orçamentos montados pelos clientes. Cada um já chega com número, itens e valores." },
  "/comercial/servicos": { t: "Serviços <span>avulsos</span>", d: "Preços, entregáveis e condições. O que mudar aqui vale para o catálogo e os novos orçamentos." },
  "/comercial/pacotes": { t: "Pacotes e <span>combos</span>", d: "A economia é calculada com os preços atuais de cada serviço." },
  "/comercial/relatorios": { t: "Relatórios <span>comerciais</span>", d: "Conversão, ticket médio, funil do catálogo e de onde vêm os clientes. Só dados reais." },
  "/comercial/configuracoes": { t: "Configurações <span>comerciais</span>", d: "Dados da empresa, pagamento, taxas, condições e categorias." },
};

export function ComercialShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const txt = TEXTOS[pathname] ?? (pathname.startsWith("/comercial/orcamentos") ? TEXTOS["/comercial/orcamentos"] : TEXTOS["/comercial"]);
  return (
    <div className="com">
      <header className="com-hero">
        <div className="visor"><i /><i /></div>
        <div className="com-hero-topo">
          <div>
            <div className="com-rotulo">Comercial</div>
            <h1 dangerouslySetInnerHTML={{ __html: txt.t }} />
            <p>{txt.d}</p>
          </div>
        </div>
        <nav className="com-abas" aria-label="Seções do comercial">
          {ABAS.map((a) => {
            const ativa = a.href === "/comercial" ? pathname === "/comercial" : pathname.startsWith(a.href);
            if (!a.pronta) {
              return (
                <span key={a.href} className="com-aba off" title="Disponível nas próximas etapas">
                  <Icone nome={a.icone} />{a.label}<small>em breve</small>
                </span>
              );
            }
            return (
              <Link key={a.href} href={a.href} className={`com-aba${ativa ? " on" : ""}`}>
                <Icone nome={a.icone} />{a.label}
              </Link>
            );
          })}
        </nav>
      </header>
      {children}
    </div>
  );
}
