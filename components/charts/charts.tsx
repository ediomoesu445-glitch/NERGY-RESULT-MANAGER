"use client";

import { Bar, BarChart as RBarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

// Chart conventions (dataviz skill): one series → one hue (--chart-series-1), no
// legend box (the card title names it); bars ≤ 24px with 4px rounded data-ends;
// 2px lines; ≥ 8px markers with a 2px surface ring; hairline solid gridlines; text
// in text tokens, never the series colour; tooltips on every chart.

const AXIS = { fill: "var(--muted-foreground)", fontSize: 12 };
const GRID = "var(--border)";
const SERIES = "var(--chart-series-1)";

type Datum = Record<string, string | number | null>;

function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: { value?: number | string; name?: string }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-foreground">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="text-muted-foreground">
          {p.name}{" "}
          <span className="font-semibold tabular-nums text-foreground">
            {p.value ?? "—"}
            {p.value != null && unit}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Single-line category label, truncated with an ellipsis (full text in the tooltip). */
function CategoryTick({ x, y, payload, maxChars = 18 }: { x?: number; y?: number; payload?: { value: string }; maxChars?: number }) {
  const v = payload?.value ?? "";
  const text = v.length > maxChars ? `${v.slice(0, maxChars - 1).trimEnd()}…` : v;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" className="fill-foreground text-xs">
      <title>{v}</title>
      {text}
    </text>
  );
}

/** Horizontal bars, one category per row: good for long labels (subjects) on phones. */
export function HBarChart({
  data,
  label,
  valueKey,
  name,
  unit = "",
  max = 100,
  rowHeight = 30,
}: {
  data: Datum[];
  label: string;
  valueKey: string;
  name: string;
  unit?: string;
  max?: number;
  rowHeight?: number;
}) {
  return (
    <div style={{ height: Math.max(120, data.length * rowHeight + 40) }}>
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart data={data} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 4 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" domain={[0, max]} tickLine={false} axisLine={false} tick={AXIS} />
          <YAxis type="category" dataKey={label} width={128} tickLine={false} axisLine={false} tick={<CategoryTick />} interval={0} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip unit={unit} />} />
          <Bar dataKey={valueKey} name={name} fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
            <LabelList dataKey={valueKey} position="right" className="fill-muted-foreground text-xs tabular-nums" formatter={(v: unknown) => (v == null ? "" : `${v}`)} />
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Vertical columns (class comparison, histograms). */
export function ColumnChart({
  data,
  label,
  valueKey,
  name,
  unit = "",
  max,
  height = 220,
  showValues = false,
}: {
  data: Datum[];
  label: string;
  valueKey: string;
  name: string;
  unit?: string;
  max?: number;
  height?: number;
  showValues?: boolean;
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RBarChart data={data} margin={{ top: showValues ? 18 : 8, right: 8, bottom: 0, left: -18 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={label} tickLine={false} axisLine={false} tick={AXIS} interval={0} />
          <YAxis domain={[0, max ?? "auto"]} allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip unit={unit} />} />
          <Bar dataKey={valueKey} name={name} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {showValues && <LabelList dataKey={valueKey} position="top" className="fill-muted-foreground text-[11px] tabular-nums" formatter={(v: unknown) => (v ? `${v}` : "")} />}
          </Bar>
        </RBarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One line over terms, value labelled at the end point only. */
export function TrendLine({ data, label, valueKey, name, unit = "", height = 200 }: { data: Datum[]; label: string; valueKey: string; name: string; unit?: string; height?: number }) {
  const lastIndex = data.map((d) => d[valueKey]).lastIndexOf(data.filter((d) => d[valueKey] != null).at(-1)?.[valueKey] ?? null);
  return (
    <div style={{ height }} role="img" aria-label={`${name}: ${data.map((d) => `${d[label]} ${d[valueKey] ?? "no data"}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 20, right: 28, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={label} tickLine={false} axisLine={false} tick={AXIS} padding={{ left: 16, right: 16 }} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} tick={AXIS} />
          <Tooltip cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }} content={<ChartTooltip unit={unit} />} />
          <Line
            type="monotone"
            dataKey={valueKey}
            name={name}
            stroke={SERIES}
            strokeWidth={2}
            connectNulls
            dot={{ r: 4, fill: SERIES, stroke: "var(--card)", strokeWidth: 2 }}
            activeDot={{ r: 6, fill: SERIES, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          >
            <LabelList
              dataKey={valueKey}
              content={(p) => {
                const { x, y, value, index } = p as { x?: number; y?: number; value?: number; index?: number };
                if (index !== lastIndex || value == null || x == null || y == null) return null;
                return (
                  <text x={x} y={y - 10} textAnchor="middle" className="fill-foreground text-xs font-semibold">
                    {value}
                  </text>
                );
              }}
            />
          </Line>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Student × subject heatmap. Sequential one-hue ramp: the series colour mixed into the
 * card surface by score, so it reads light→dark in light mode and stays ordered in dark.
 */
export function Heatmap({
  columns,
  rows,
  rowHrefPrefix,
}: {
  columns: { code: string; name: string }[];
  rows: { id: string; name: string; average: number | null; cells: (number | null)[] }[];
  /** e.g. "/students/": each name links to prefix + row id. */
  rowHrefPrefix?: string;
}) {
  const strength = (v: number) => 8 + Math.round((Math.max(0, Math.min(100, v)) / 100) * 82);
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-card pr-2 text-left font-medium text-muted-foreground">Student</th>
            {columns.map((c) => (
              <th key={c.code} title={c.name} className="w-11 font-medium text-muted-foreground">
                {c.code}
              </th>
            ))}
            <th className="w-12 pl-1 font-medium text-muted-foreground">Avg</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="sticky left-0 z-10 max-w-[9rem] truncate bg-card pr-2 sm:max-w-[12rem]">
                {rowHrefPrefix ? (
                  <a href={`${rowHrefPrefix}${r.id}`} className="hover:underline">
                    {r.name}
                  </a>
                ) : (
                  r.name
                )}
              </td>
              {r.cells.map((v, i) => {
                const s = v == null ? 0 : strength(v);
                return (
                  <td
                    key={i}
                    title={`${r.name} · ${columns[i].name}: ${v ?? "no result"}`}
                    className={cn("h-7 w-11 rounded text-center tabular-nums", v == null && "text-muted-foreground", s > 55 ? "text-white" : "text-foreground")}
                    style={{ background: v == null ? "var(--muted)" : `color-mix(in oklch, var(--chart-series-1) ${s}%, var(--card))` }}
                  >
                    {v ?? "–"}
                  </td>
                );
              })}
              <td className="pl-1 text-center font-semibold tabular-nums">{r.average ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground" aria-hidden>
        <span>0</span>
        <span className="h-2 w-32 rounded-full" style={{ background: "linear-gradient(to right, color-mix(in oklch, var(--chart-series-1) 8%, var(--card)), var(--chart-series-1))" }} />
        <span>100</span>
      </div>
    </div>
  );
}
