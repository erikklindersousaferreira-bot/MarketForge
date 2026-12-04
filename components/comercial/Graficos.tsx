"use client";

// components/comercial/Graficos.tsx — Gráficos simples dos relatórios (SVG/HTML, uma cor, com dica ao passar o mouse).
import { useState } from "react";

const LJ = "#FF6B00";

/** R$ compacto para eixos: 1.234.500 centavos → "R$ 12,3 mil" */
export function reaisCompacto(centavos: number): string {
  const v = centavos / 100;
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `R$ ${(v / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
}

function tetoBonito(max: number): number {
  if (max <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

export type Coluna = { rotulo: string; valor: number; dica: React.ReactNode };

/** Colunas verticais de uma série (ex.: valor aprovado por dia) */
export function Colunas({ dados, formatar, altura = 220, titulo }: { dados: Coluna[]; formatar: (v: number) => string; altura?: number; titulo: string }) {
  const [foco, setFoco] = useState<number | null>(null);
  const max = tetoBonito(Math.max(0, ...dados.map((d) => d.valor)));
  const n = dados.length || 1;
  const L = 1000, A = altura, esq = 0, base = A - 26, topo = 10;
  const passo = L / n;
  const larg = Math.max(2, Math.min(38, passo * 0.62));
  const y = (v: number) => base - ((base - topo) * v) / max;
  const marcas = [0, max / 2, max];
  const cadaRotulo = Math.ceil(n / (n > 20 ? 8 : 12));
  return (
    <div className="com-graf" role="img" aria-label={titulo}>
      <div className="com-graf-eixo">{[...marcas].reverse().map((m, i) => <span key={i} style={{ top: `${(y(m) / A) * 100}%` }}>{formatar(m)}</span>)}</div>
      <div className="com-graf-area">
        <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" style={{ height: altura }}>
          {marcas.map((m, i) => <line key={i} x1={esq} x2={L} y1={y(m)} y2={y(m)} stroke="#ececee" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {dados.map((d, i) => {
            const x = i * passo + (passo - larg) / 2;
            const h = Math.max(0, base - y(d.valor));
            const r = Math.min(4, larg / 2, h);
            return (
              <g key={i}>
                {h > 0 && (
                  <path d={`M${x},${base} V${base - h + r} Q${x},${base - h} ${x + r},${base - h} H${x + larg - r} Q${x + larg},${base - h} ${x + larg},${base - h + r} V${base} Z`}
                    fill={LJ} opacity={foco == null || foco === i ? 1 : 0.35} />
                )}
                <rect x={i * passo} y={0} width={passo} height={base} fill="transparent" onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)} onClick={() => setFoco(foco === i ? null : i)} />
              </g>
            );
          })}
          <line x1={esq} x2={L} y1={base} y2={base} stroke="#d4d4d8" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="com-graf-x">
          {dados.map((d, i) => <span key={i} style={{ left: `${((i + 0.5) / n) * 100}%` }}>{i % cadaRotulo === 0 ? d.rotulo : ""}</span>)}
        </div>
        {foco != null && dados[foco] && (
          <div className="com-graf-dica" style={{ left: `${((foco + 0.5) / n) * 100}%`, top: `${(y(dados[foco].valor) / A) * 100}%` }}>
            <b>{dados[foco].rotulo}</b>{dados[foco].dica}
          </div>
        )}
      </div>
    </div>
  );
}

/** Barras horizontais com rótulo e valor (ranking, funil) */
export function Barras({ linhas, formatar = (v) => String(v), vazio }: {
  linhas: { rotulo: string; valor: number; extra?: string }[]; formatar?: (v: number) => string; vazio?: string;
}) {
  const max = Math.max(0, ...linhas.map((l) => l.valor));
  if (!linhas.length || max === 0) return <div className="com-graf-vazio">{vazio ?? "Sem dados no período."}</div>;
  return (
    <div className="com-hbars">
      {linhas.map((l, i) => (
        <div key={i} className="com-hbar" title={`${l.rotulo}: ${formatar(l.valor)}${l.extra ? ` · ${l.extra}` : ""}`}>
          <div className="t"><span>{l.rotulo}</span><b>{formatar(l.valor)}{l.extra && <small>{l.extra}</small>}</b></div>
          <div className="trilho"><i style={{ width: `${Math.max(l.valor > 0 ? 1.5 : 0, (l.valor / max) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}
