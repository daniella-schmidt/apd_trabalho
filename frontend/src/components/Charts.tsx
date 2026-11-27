// Gráficos em SVG/HTML puro: sem dependências extras.
import type { ReactNode } from "react";

export const PALETTE = ["#192A51", "#967AA1", "#AAA1C8", "#D5C6E0", "#4B3E73", "#6C5A87", "#3A4A7A", "#C9B8D6"];
export type Pt = { label: string; value: number };
export type Series = { name: string; color?: string; points: Pt[] };

const Empty = () => <p className="muted small">Sem dados no período.</p>;
const txt = { fontSize: 10, fill: "currentColor", opacity: 0.85 } as const;

/** Escala com 4 intervalos em passos "redondos" (1, 2, 5, 10...). */
function scale(v: number) {
  for (let p = 1; ; p *= 10)
    for (const m of [1, 2, 5]) if (m * p * 4 >= v) return { max: m * p * 4, step: m * p };
}

const Legend = ({ items }: { items: { name: string; color: string }[] }) => (
  <div className="legend">{items.map((i) => <span key={i.name}><i style={{ background: i.color }} />{i.name}</span>)}</div>
);

/** Linhas (várias séries) ou área quando `area` = true. */
export function LineChart({ series, area = false, height = 220 }: { series: Series[]; area?: boolean; height?: number }) {
  const n = series[0]?.points.length || 0;
  if (!n) return <Empty />;
  const W = 640, H = height, L = 34, R = 10, T = 10, B = 24;
  const { max, step } = scale(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.value))));
  const x = (i: number) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const every = Math.ceil(n / 7);
  const colors = series.map((s, i) => s.color || PALETTE[i % PALETTE.length]);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(i * step)} y2={y(i * step)} stroke="currentColor" opacity=".12" />
            <text x={L - 6} y={y(i * step) + 4} textAnchor="end" {...txt}>{i * step}</text>
          </g>
        ))}
        {series[0].points.map((p, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" {...txt}>{p.label}</text>)}
        {series.map((s, si) => {
          const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join("");
          return (
            <g key={s.name}>
              {area && <path d={`${d}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={colors[si]} opacity=".18" />}
              <path className="line-path" pathLength={1} d={d} fill="none" stroke={colors[si]} strokeWidth="2" strokeLinejoin="round" />
              {n <= 31 && s.points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="3" fill={colors[si]}><title>{`${s.name}: ${p.value} (${p.label})`}</title></circle>)}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <Legend items={series.map((s, i) => ({ name: s.name, color: colors[i] }))} />}
    </>
  );
}

/** Barras verticais (também serve de histograma). */
export function BarChart({ data, color = PALETTE[0], height = 220 }: { data: Pt[]; color?: string; height?: number }) {
  const n = data.length;
  if (!n) return <Empty />;
  const W = 640, H = height, L = 34, R = 10, T = 10, B = 24;
  const { max, step } = scale(Math.max(1, ...data.map((d) => d.value)));
  const bw = (W - L - R) / n;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const every = Math.ceil(n / 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={y(i * step)} y2={y(i * step)} stroke="currentColor" opacity=".12" />
          <text x={L - 6} y={y(i * step) + 4} textAnchor="end" {...txt}>{i * step}</text>
        </g>
      ))}
      {data.map((d, i) => (
        <g key={i}>
          <rect className="bar-rect" x={L + i * bw + bw * 0.15} y={y(d.value)} width={Math.max(1, bw * 0.7)} height={y(0) - y(d.value)} rx="2" fill={color}>
            <title>{`${d.label}: ${d.value}`}</title>
          </rect>
          {i % every === 0 && <text x={L + i * bw + bw / 2} y={H - 6} textAnchor="middle" {...txt}>{d.label}</text>}
        </g>
      ))}
    </svg>
  );
}

/** Ranking em barras horizontais. */
export function HBar({ data, color = PALETTE[1], format = (v: number) => String(v) }: { data: Pt[]; color?: string; format?: (v: number) => string }) {
  if (!data.length) return <Empty />;
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="hbar">
      {data.map((d) => (
        <div key={d.label} className="hbar-row" title={`${d.label}: ${format(d.value)}`}>
          <span className="hbar-label">{d.label}</span>
          <span className="hbar-track"><i style={{ width: `${(d.value / max) * 100}%`, background: color }} /></span>
          <b>{format(d.value)}</b>
        </div>
      ))}
    </div>
  );
}

/** Rosca (donut) ou pizza (`pie`). */
export function Donut({ data, pie = false, centerLabel = "total" }: { data: Pt[]; pie?: boolean; centerLabel?: string }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return <Empty />;
  const c = 90, t = pie ? c : 30, r = c - t / 2, C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 180 180" className="donut" role="img">
        {data.map((d, i) => {
          const f = d.value / total;
          const el = (
            <circle key={d.label} cx={c} cy={c} r={r} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={t}
              strokeDasharray={`${f * C} ${C}`} strokeDashoffset={-acc * C} transform={`rotate(-90 ${c} ${c})`}>
              <title>{`${d.label}: ${d.value} (${Math.round(f * 100)}%)`}</title>
            </circle>
          );
          acc += f;
          return el;
        })}
        {!pie && <>
          <text x={c} y={c + 2} textAnchor="middle" fontSize="24" fontWeight="700" fill="currentColor">{total}</text>
          <text x={c} y={c + 18} textAnchor="middle" fontSize="10" fill="currentColor" opacity=".85">{centerLabel}</text>
        </>}
      </svg>
      <ul className="legend col">
        {data.map((d, i) => (
          <li key={d.label}><i style={{ background: PALETTE[i % PALETTE.length] }} />{d.label}<b>{d.value} <small>({Math.round((d.value / total) * 100)}%)</small></b></li>
        ))}
      </ul>
    </div>
  );
}

/** Mapa de calor: linhas (dia da semana) x 24 horas. */
export function Heatmap({ matrix, rows, color = PALETTE[0] }: { matrix: number[][]; rows: string[]; color?: string }) {
  const max = Math.max(1, ...matrix.flat());
  const W = 640, L = 34, T = 4, cw = (W - L) / 24, ch = 22, H = T + rows.length * ch + 18;
  if (!matrix.flat().some(Boolean)) return <Empty />;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
      {rows.map((rl, r) => (
        <g key={rl}>
          <text x={L - 6} y={T + r * ch + 15} textAnchor="end" {...txt}>{rl}</text>
          {matrix[r].map((v, h) => (
            <rect key={h} x={L + h * cw} y={T + r * ch} width={cw - 2} height={ch - 2} rx="3"
              fill={v ? color : "currentColor"} opacity={v ? 0.15 + (0.85 * v) / max : 0.06}>
              <title>{`${rl}, ${String(h).padStart(2, "0")}h: ${v}`}</title>
            </rect>
          ))}
        </g>
      ))}
      {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => <text key={h} x={L + h * cw + cw / 2} y={H - 4} textAnchor="middle" {...txt}>{h}h</text>)}
    </svg>
  );
}

/** Dispersão: eixo X numérico, eixo Y de 0 a 5. */
export function Scatter({ points, xTitle, yTitle, color = PALETTE[1] }: { points: { x: number; y: number; label: string }[]; xTitle: string; yTitle: string; color?: string }) {
  if (!points.length) return <Empty />;
  const W = 640, H = 250, L = 40, R = 12, T = 10, B = 34;
  const { max, step } = scale(Math.max(1, ...points.map((p) => p.x)));
  const x = (v: number) => L + ((W - L - R) * v) / max;
  const y = (v: number) => T + (H - T - B) * (1 - v / 5);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
      {[0, 1, 2, 3, 4, 5].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".12" />
          <text x={L - 6} y={y(v) + 4} textAnchor="end" {...txt}>{v}</text>
        </g>
      ))}
      {[0, 1, 2, 3, 4].map((i) => <text key={i} x={x(i * step)} y={H - 16} textAnchor="middle" {...txt}>{i * step}</text>)}
      <text x={(L + W - R) / 2} y={H - 2} textAnchor="middle" {...txt}>{xTitle}</text>
      <text transform={`translate(10 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" {...txt}>{yTitle}</text>
      {points.map((p, i) => (
        <circle key={i} cx={x(p.x)} cy={y(p.y)} r="5" fill={color} opacity=".75">
          <title>{`${p.label}: ${p.x} avaliações, média ${p.y}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export const Card = ({ title, sub, wide, children }: { title: string; sub?: string; wide?: boolean; children: ReactNode }) => (
  <section className={`chart-card${wide ? " wide" : ""}`}>
    <h3>{title}</h3>
    {sub && <p className="muted small">{sub}</p>}
    {children}
  </section>
);