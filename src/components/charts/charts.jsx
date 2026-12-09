"use client";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LineChart, Line, Cell } from "recharts";

// Validated reference palette (dataviz skill): fixed categorical order, never cycled.
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const STATUS = { good: "#0aac23", warning: "#fbb315", serious: "#f18a59", critical: "#dc3c3d", neutral: "#94a3b8" };
const INK2 = "#666666";
const GRID = "#e7e7e7";

const axis = { tick: { fill: INK2, fontSize: 11 }, axisLine: false, tickLine: false };

function fmtNum(v, money) {
  if (typeof v !== "number") return v;
  if (money) return new Intl.NumberFormat("en-US", { notation: Math.abs(v) >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);
}

function TooltipBox({ active, payload, label, unit, money }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-white px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-slate-900">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-700">
          <span className="inline-block size-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-slate-900">{money ? Number(p.value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : fmtNum(p.value)}{unit || ""}</span>
        </div>
      ))}
    </div>
  );
}

function Empty({ height, text = "No data for this period yet." }) {
  return <div className="grid place-items-center rounded-md border border-dashed text-sm text-muted-foreground" style={{ height }}>{text}</div>;
}

/** Vertical bars; `series` = [{ key, name }]. One series → no legend. */
export function ColumnChart({ data, x, series, height = 260, money, unit, stacked }) {
  if (!data?.length || data.every((d) => series.every((s) => !d[s.key]))) return <Empty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={2} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, money)} width={52} />
        <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} content={<TooltipBox money={money} unit={unit} />} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: INK2 }} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color || SERIES[i]} maxBarSize={24} radius={stacked && i < series.length - 1 ? 0 : [4, 4, 0, 0]} stackId={stacked ? "a" : undefined} stroke="#fff" strokeWidth={stacked ? 2 : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars for ranked categories. `colorFor(row)` may return a status color. */
export function BarList({ data, label, value, height, money, unit, colorFor, name = "Value", max }) {
  if (!data?.length) return <Empty height={height || 200} />;
  const h = height || Math.max(140, data.length * 34 + 20);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" {...axis} tickFormatter={(v) => fmtNum(v, money)} domain={max ? [0, max] : [0, "auto"]} />
        <YAxis type="category" dataKey={label} {...axis} width={130} tick={{ fill: "#334155", fontSize: 11 }} tickFormatter={(v) => (String(v).length > 20 ? String(v).slice(0, 19) + "…" : v)} />
        <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} content={<TooltipBox money={money} unit={unit} />} />
        <Bar dataKey={value} name={name} maxBarSize={20} radius={[0, 4, 4, 0]} fill={SERIES[0]}>
          {colorFor && data.map((row, i) => <Cell key={i} fill={colorFor(row)} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({ data, x, series, height = 260, money }) {
  if (!data?.length) return <Empty height={height} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} tickFormatter={(v) => fmtNum(v, money)} width={44} allowDecimals={false} />
        <Tooltip cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} content={<TooltipBox money={money} />} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: INK2 }} />}
        {series.map((s, i) => (
          <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color || SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
