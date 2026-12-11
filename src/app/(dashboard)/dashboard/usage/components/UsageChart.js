"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Card from "@/shared/components/Card";
import { fmtCompactTokens } from "./tokenDisplay";

const fmtCost = (n) => `$${(n || 0).toFixed(4)}`;
const fmtRequests = (n) => (n || 0).toLocaleString();

const VIEW_MODES = [
  { value: "tokens", label: "Tokens", formatter: fmtCompactTokens, color: "#6366f1" },
  { value: "requests", label: "Requests", formatter: fmtRequests, color: "#14b8a6" },
  { value: "cost", label: "Cost", formatter: fmtCost, color: "#f59e0b" },
];

export default function UsageChart({ period = "7d" }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [viewMode, setViewMode] = useState("tokens");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function fetchData() {
      try {
        const res = await fetch(`/api/usage/chart?period=${period}`, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error("Invalid usage chart data");
        if (!signal.aborted) setResult({ period, attempt, data });
      } catch (error) {
        if (signal.aborted) return;
        console.error("Failed to fetch chart data:", error);
        setResult({ period, attempt, data: null });
      }
    }
    fetchData();
    return () => controller.abort();
  }, [period, attempt]);

  const cfg = VIEW_MODES.find((mode) => mode.value === viewMode);
  const loading = result?.period !== period || result.attempt !== attempt;
  const data = loading ? null : result.data;
  const hasData = data?.some((point) => point[viewMode] > 0);

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-main">Usage trend</h3>
        <div role="group" aria-label="Usage trend metric" className="grid w-full grid-cols-3 gap-1 rounded-full lg-inset p-1 sm:w-auto">
          {VIEW_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={viewMode === m.value}
              onClick={() => setViewMode(m.value)}
              className={`min-h-9 rounded-full px-2 text-sm font-medium transition-colors sm:px-3 ${viewMode === m.value ? "bg-primary text-neutral-950 shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-2"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 px-2 text-center text-sm text-text-muted">
          <p role="status">{loading ? "Loading usage trend…" : data ? `No ${cfg.label.toLowerCase()} for this period` : "Could not load usage trend"}</p>
          {!loading && !data && (
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="min-h-9 rounded-full px-3 font-medium text-text-main underline">
              Retry
            </button>
          )}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} title={`${cfg.label} over time`} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" strokeOpacity={0.6} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={false}
              minTickGap={14}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={cfg.formatter}
              allowDecimals={viewMode === "cost"}
              width="auto"
            />
            <Tooltip
              itemStyle={{ color: "var(--color-text-main)" }}
              contentStyle={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
                boxShadow: "var(--lg-shadow)",
                fontSize: "12px",
                color: "var(--color-text-main)",
              }}
              formatter={(value) => [cfg.formatter(value), cfg.label]}
            />
            <Area
              type="monotone"
              dataKey={viewMode}
              stroke={cfg.color}
              strokeWidth={2}
              fill={cfg.color}
              fillOpacity={0.12}
              dot={data.length === 1 ? { r: 4, fill: cfg.color } : false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
};
