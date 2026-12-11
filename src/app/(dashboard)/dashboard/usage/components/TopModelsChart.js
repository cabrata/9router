"use client";

import { useState, useMemo } from "react";
import PropTypes from "prop-types";
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import Card from "@/shared/components/Card";
import { fmtCompactTokens, USAGE_CHART_COLORS } from "./tokenDisplay";

const truncate = (name) => name.length > 14 ? `${name.slice(0, 13)}…` : name;

export default function TopModelsChart({ byModel }) {
  const [viewMode, setViewMode] = useState("tokens");

  const chartData = useMemo(() => {
    if (!byModel) return [];
    return Object.entries(byModel)
      .map(([key, data]) => ({
        name: data.rawModel && data.provider ? `${data.rawModel} (${data.provider})` : data.rawModel || key,
        tokens: (data.promptTokens || 0) + (data.completionTokens || 0),
        requests: data.requests || 0,
      }))
      .filter((d) => d[viewMode] > 0)
      .sort((a, b) => b[viewMode] - a[viewMode])
      .slice(0, 5);
  }, [byModel, viewMode]);

  const fmt = viewMode === "tokens" ? fmtCompactTokens : (value) => value.toLocaleString();
  const label = viewMode === "tokens" ? "Tokens" : "Requests";

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-main">Top models</h3>
        <div role="group" aria-label="Top models metric" className="grid grid-cols-2 items-center gap-1 rounded-full lg-inset p-1">
          <button
            type="button"
            aria-pressed={viewMode === "tokens"}
            onClick={() => setViewMode("tokens")}
            className={`min-h-9 rounded-full px-2.5 text-xs font-medium transition-colors ${viewMode === "tokens" ? "bg-primary text-neutral-950 shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-2"}`}
          >
            Tokens
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "requests"}
            onClick={() => setViewMode("requests")}
            className={`min-h-9 rounded-full px-2.5 text-xs font-medium transition-colors ${viewMode === "requests" ? "bg-primary text-neutral-950 shadow-sm" : "text-text-muted hover:text-text-main hover:bg-surface-2"}`}
          >
            Requests
          </button>
        </div>
      </div>

      {!chartData.length ? (
        <div role="status" className="flex min-h-[180px] items-center justify-center px-2 text-center text-sm text-text-muted">No models with {label.toLowerCase()} in this period</div>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart
            data={chartData}
            title={`Top models by ${label.toLowerCase()}`}
            layout="vertical"
            margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" strokeOpacity={0.6} horizontal={false} />
            <XAxis
              type="number"
              tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={fmt}
              allowDecimals={false}
              tickCount={4}
            />
            <YAxis
              type="category"
              dataKey="name"
              tickFormatter={truncate}
              tick={{ fontSize: 12, fill: "var(--color-text-muted)" }}
              tickLine={false}
              axisLine={false}
              width={112}
            />
            <Tooltip
              itemStyle={{ color: "var(--color-text-main)" }}
              contentStyle={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "12px",
                boxShadow: "var(--lg-shadow)",
                fontSize: "12px",
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                maxWidth: "min(18rem, 75vw)",
                color: "var(--color-text-main)",
              }}
              formatter={(value) => [fmt(value), label]}
            />
            <Bar dataKey={viewMode} radius={[0, 4, 4, 0]} maxBarSize={28} isAnimationActive={false}>
              {chartData.map(({ name }, i) => <Cell key={`${name}-${i}`} fill={USAGE_CHART_COLORS[i % USAGE_CHART_COLORS.length]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

TopModelsChart.propTypes = {
  byModel: PropTypes.object,
};
