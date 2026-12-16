"use client";

import { type PointerEvent, useId, useState } from "react";
import { ChartNoAxesColumn, ChartSpline, ChartPie, Landmark, PackageCheck, TrendingUp, Wallet } from "lucide-react";
import type { AdminRevenueTotals, AdminRevenueProviderRow, RevenuePoint } from "@/lib/db/admin-reporting";
import type { AdminRevenuePeriod } from "@/lib/admin-revenue-query";
import { formatCurrency } from "@/lib/utils";
import s from "./reports.module.css";

const palette = ["var(--jade)", "var(--iris)", "var(--gold)", "var(--sky)", "#ed8b8b", "#6cbec8"];
const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
const percent = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%";

function curve(values: number[], low: number, high: number) {
  const y = (v: number) => 200 - (v - low) * 200 / (high - low || 1);
  const step = 600 / Math.max(1, values.length - 1);
  return values.map((value, i) => i === 0 ? "M0 " + y(value)
    : `C${(i - .55) * step} ${y(values[i - 1])} ${(i - .45) * step} ${y(value)} ${i * step} ${y(value)}`).join(" ");
}

function MiniChart({ values }: { values: number[] }) {
  const id = useId();
  if (values.length < 2) return null;
  const line = curve(values, Math.min(...values), Math.max(...values));
  return <svg viewBox="0 -10 600 225" preserveAspectRatio="none" className={s.spark} aria-hidden>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".26" /><stop offset="1" stopColor="currentColor" stopOpacity=".01" />
    </linearGradient></defs>
    <path d={line + " L600 218 H0 Z"} fill={`url(#${id})`} />
    <path d={line} stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="1.7" fill="none" />
  </svg>;
}

export function ReportMetrics({ totals, series, paidOrders, days }: {
  totals: AdminRevenueTotals; series: RevenuePoint[]; paidOrders?: number; days: number;
}) {
  const avg = (value: number) => formatCurrency(value / (totals.orderCount || 1));
  const cards = [
    { key: "revenue", label: "Doanh thu", icon: Wallet, color: palette[0], note: formatCurrency(totals.revenue / Math.max(days, 1)) + " / ngày" },
    { key: "providerCost", label: "Giá vốn", icon: Landmark, color: palette[2], note: avg(totals.providerCost) + " / đơn" },
    { key: "profit", label: "Lợi nhuận gộp", icon: TrendingUp, color: palette[1], note: "Biên lãi " + percent(totals.revenue ? totals.profit / totals.revenue * 100 : 0) },
    { key: "orderCount", label: "Đơn đã giao", icon: PackageCheck, color: palette[3], note: paidOrders === undefined ? avg(totals.revenue) + " / đơn" : paidOrders + " đơn đã thanh toán" },
  ] as const;
  return <section className={s.metrics} aria-label="Kết quả kinh doanh">
    {cards.map(({ key, label, icon: Icon, note, color }) => <article key={key} className={s.card}>
      <div className={s.caption}><span style={{ color }}><Icon size={17} /></span>{label}</div>
      <strong>{key === "orderCount" ? totals[key] : formatCurrency(totals[key])}</strong>
      <div className={s.meta} style={{ color }}><span>{note}</span><MiniChart values={series.map(point => point[key])} /></div>
    </article>)}
  </section>;
}

function Trend({ points, monthly }: { points: RevenuePoint[]; monthly: boolean }) {
  const [selected, select] = useState<number | null>(null);
  const [bars, setBars] = useState(false);
  const id = useId();
  const lines = [
    { key: "revenue", label: "Doanh thu", color: palette[0] },
    { key: "profit", label: "Lợi nhuận", color: palette[1] },
  ] as const;
  const amounts = points.flatMap(p => [p.revenue, p.profit]);
  const floor = Math.min(0, ...amounts);
  const ceil = Math.max(0, ...amounts);
  const scale = 10 ** Math.floor(Math.log10((ceil - floor || 4) / 4));
  const step = Math.ceil((ceil - floor || 4) / 4 / scale) * scale;
  const low = Math.floor(floor / step) * step;
  const high = Math.max(Math.ceil(ceil / step) * step, low + step);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => high - i * step);
  const posY = (val: number) => 100 * (high - val) / (high - low);
  const posX = (i: number) => bars || points.length === 1 ? (i + .5) / points.length * 100 : i / (points.length - 1) * 100;
  const date = (point: RevenuePoint) => monthly ? point.date.slice(0, 7).split("-").reverse().join("/") : point.date.slice(5).split("-").reverse().join("/");
  const focus = selected === null ? null : points[selected];
  function locate(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const index = bars ? Math.floor(x * points.length) : Math.round(x * (points.length - 1));
    select(Math.max(0, Math.min(points.length - 1, index)));
  }
  const labels = Math.min(6, points.length);
  return <article className={s.panel}>
    <header><h2>Doanh thu và lợi nhuận</h2>
      <div className={s.switch}>
        {[false,true].map(value => <button key={String(value)} aria-pressed={bars === value} aria-label={value ? "Biểu đồ cột" : "Biểu đồ đường"} onClick={() => setBars(value)}>
          {value ? <ChartNoAxesColumn size={16}/> : <ChartSpline size={16}/>}
        </button>)}
      </div>
    </header>
    <div className={s.legend}>{lines.map(line => <span key={line.key}><i style={{background:line.color}}/>{line.label}</span>)}</div>
    {!points.length ? <div className={s.empty}><ChartSpline/>Chưa có đơn đã giao trong kỳ này.</div> :
      <div className={s.plot} role="slider" aria-label={monthly ? "Số liệu theo tháng" : "Số liệu theo ngày"}
        tabIndex={0} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={(selected ?? points.length - 1) + 1}
        aria-valuetext={focus ? date(focus) + ", doanh thu " + formatCurrency(focus.revenue) + ", lãi " + formatCurrency(focus.profit) : undefined}
        onFocus={() => select(current => current ?? points.length - 1)} onBlur={() => select(null)}
        onPointerMove={locate} onPointerDown={locate}
        onPointerLeave={event => { if (event.pointerType === "mouse") select(null); }}
        onKeyDown={event => {
          if (event.key === "Escape") select(null);
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            select(Math.max(0, Math.min(points.length - 1, (selected ?? points.length - 1) + (event.key === "ArrowRight" ? 1 : -1))));
          }
        }}>
        {ticks.map(tick => <div key={tick} className={s.gridline} style={{top:posY(tick)+"%"}}><span>{compact.format(tick)}</span></div>)}
        <svg key={String(bars)} viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor={palette[0]} stopOpacity=".22"/><stop offset="1" stopColor={palette[0]} stopOpacity=".015"/>
          </linearGradient></defs>
          {lines.map(({ key, color }, i) => {
            const line = curve(points.map(p => p[key]), low, high);
            const width = Math.min(25, 226 / points.length);
            return <g key={key}>
              {bars ? points.map((p, index) => <rect key={p.date} className={s.bar}
                x={posX(index) * 6 + (i ? 1 : -1) * (width + 1) / 2 - width / 2} width={width} rx={Math.min(4,width/3)}
                y={posY(Math.max(0,p[key])) * 2} height={Math.abs(posY(p[key]) - posY(0)) * 2} fill={color} />) : <>
                {!i && points.length > 1 && <path className={s.area} d={line + ` L600 ${posY(0)*2} H0 Z`} fill={`url(#${id})`}/>}
                <path d={line} stroke={color} pathLength={1} className={s.line} strokeWidth="2.6" fill="none" vectorEffect="non-scaling-stroke"/>
              </>}
            </g>;
          })}
        </svg>
        {Array.from({ length: labels }, (_, i) => {
          const index = Math.round(i * (points.length - 1) / (labels - 1 || 1));
          return <span className={s.tick} key={index} style={{left:posX(index)+"%"}}>{date(points[index])}</span>;
        })}
        {((focus && selected !== null) || (!bars && points.length === 1)) && <div className={s.cursor} style={{left:posX(selected ?? 0)+"%"}}>
          {!bars && lines.map(l => <i key={l.key} style={{top:posY((focus || points[0])[l.key])+"%", background:l.color}} />)}
        </div>}
        {focus && selected !== null && <div className={s.bubble} style={{left:`clamp(58px,${posX(selected)}%,calc(100% - 85px))`}}>
          <b>{date(focus)} · {focus.orderCount} đơn</b>
          {lines.map(l => <div key={l.key}><i style={{background:l.color}}/>{l.label}<strong>{formatCurrency(focus[l.key])}</strong></div>)}
        </div>}
      </div>}
  </article>;
}

function Distribution({ rows, total }: {rows: AdminRevenueProviderRow[]; total:number}) {
  const [active, setActive] = useState<number | null>(null);
  const row = active === null ? undefined : rows[active];
  const share = (value:number) => total > 0 ? 100 * value / total : 0;
  return <article className={s.panel}>
    <header><h2>Doanh thu theo nguồn</h2><ChartPie size={18}/></header>
    <div className={s.ring}>
      <svg viewBox="0 0 160 160" aria-hidden>
        <circle cx="80" cy="80" r="67" fill="none" stroke="var(--soft)" strokeWidth="19" />
        {rows.map((item, i) => {
          const start = share(rows.slice(0,i).reduce((sum,prev)=>sum+prev.revenue,0));
          const size = share(item.revenue);
          const gap = size < 100 ? Math.min(.85, size/4) : 0;
          return size > 0 && <circle key={item.providerId ?? i} cx="80" cy="80" r="67" fill="none" pathLength="100"
            stroke={palette[i % palette.length]} strokeWidth={active === i ? 23 : 19}
            strokeDasharray={`${size-gap} ${100-size+gap}`} strokeDashoffset={-start-gap/2}
            opacity={row && active !== i ? .33 : 1}
            onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} />;
        })}
      </svg>
      <div>{row ? <><small>{row.providerName}</small><b>{percent(share(row.revenue))}</b></> : <><small>Tổng doanh thu</small><b>{compact.format(total)} đ</b></>}</div>
    </div>
    <div className={s.sources}>
      {rows.map((item,i) => <button key={item.providerId ?? i} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
        onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} onClick={() => setActive(i)}
        title={item.providerName + " · " + item.orderCount + " đơn · Lãi " + formatCurrency(item.profit)}>
        <i style={{background:palette[i % palette.length]}}/><span>{item.providerName}</span><b>{formatCurrency(item.revenue)}</b>{percent(share(item.revenue))}
      </button>)}
      {!rows.length && <p>Chưa có doanh thu.</p>}
    </div>
  </article>;
}

export function ReportCharts({ series, providers, total, period }: {
  series: RevenuePoint[]; providers: AdminRevenueProviderRow[]; total:number; period:AdminRevenuePeriod;
}) {
  return <section className={s.charts}>
    <Trend key={period} points={series} monthly={period === "all"}/>
    <Distribution rows={providers} total={total}/>
  </section>;
}
