"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { FREE_PROVIDERS, AI_PROVIDERS } from "@/shared/constants/providers";

// Keep providers without serviceKinds (default LLM) or with "llm" in serviceKinds
function isLLMProvider(id) {
  const p = AI_PROVIDERS[id];
  if (!p?.serviceKinds) return true;
  return p.serviceKinds.includes("llm");
}
import Badge from "./Badge";
import ProviderTopology from "@/app/(dashboard)/dashboard/usage/components/ProviderTopology";
import OverviewCards from "@/app/(dashboard)/dashboard/usage/components/OverviewCards";
import LiveStats from "@/app/(dashboard)/dashboard/usage/components/LiveStats";
import UsageTable, { fmt, fmtTime } from "@/app/(dashboard)/dashboard/usage/components/UsageTable";
import useUsageStream from "@/shared/hooks/useUsageStream";
import dynamic from "next/dynamic";
// Keep the chart library out of the initial bundle.
const UsageChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/UsageChart"), { ssr: false });
const ProviderBarChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/ProviderBarChart"), { ssr: false });
const TopModelsChart = dynamic(() => import("@/app/(dashboard)/dashboard/usage/components/TopModelsChart"), { ssr: false });

const EMPTY = [];
const REQUEST_TIME = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function RecentRequests({ requests = [] }) {
  return (
    <section aria-label="Recent requests" className="flex min-h-44 min-w-0 flex-col rounded-2xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3.5">
        <h2 className="text-sm font-semibold text-text-main">Recent requests</h2>
        <p className="mt-0.5 text-xs text-text-muted">Latest completed requests, across all periods.</p>
      </header>

      {!requests.length ? (
        <p className="m-auto px-4 py-8 text-center text-sm text-text-muted">No requests yet.</p>
      ) : (
        <div tabIndex={0} role="region" aria-label="Recent request rows" className="max-h-64 overflow-auto rounded-b-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
          <table className="w-full table-fixed border-collapse text-xs">
            <thead className="sticky top-0 bg-surface">
              <tr className="border-b border-border">
                <th scope="col" className="py-2 pl-4 text-left font-semibold text-text-muted">Model</th>
                <th scope="col" className="w-24 py-2 text-right font-semibold text-text-muted sm:w-32">In / Out</th>
                <th scope="col" className="w-23 py-2 pr-4 text-right font-semibold text-text-muted">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {requests.map((r, i) => {
                const ok = !r.status || r.status === "ok" || r.status === "success";
                const time = new Date(r.timestamp);
                return (
                  <tr key={i} className="hover:bg-surface-2 transition-colors">
                    <td className="py-2 pl-4 pr-1">
                      <div className="flex items-center gap-1.5">
                        <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${ok ? "bg-success" : "bg-danger"}`} />
                        <span className={ok ? "sr-only" : "shrink-0 font-semibold text-danger"}>{ok ? "Success" : "Error"}</span>
                        <span title={r.model} className="truncate font-mono">{r.model}</span>
                      </div>
                      {r.cachedTokens > 0 && <div className="ml-3 break-words text-info tabular-nums">Cache read: {fmt(r.cachedTokens)}</div>}
                    </td>
                    <td className="break-words py-2 text-right tabular-nums">
                      <span className="text-brand-800 dark:text-brand-200">{fmt(r.promptTokens)}</span>
                      {" / "}
                      <span className="text-success">{fmt(r.completionTokens)}</span>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-4 text-right text-text-muted tabular-nums">
                      {Number.isFinite(time.getTime()) ? <time dateTime={r.timestamp} title={time.toLocaleString()}>{REQUEST_TIME.format(time)}</time> : "Unknown"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function sortData(dataMap, pendingMap = {}, sortBy, sortOrder) {
  return Object.entries(dataMap || {})
    .map(([key, data]) => {
      const totalTokens = (data.promptTokens || 0) + (data.completionTokens || 0);
      const totalCost = data.cost || 0;
      // ponytail: cost split is a token-share allocation of the (rate-accurate)
      // server total, not a per-rate recompute. cached is a subset of prompt, so
      // peel it out of the input share. Upgrade to a stored per-component cost
      // breakdown if exact cached-rate cost display is needed.
      const cachedTokens = data.cachedTokens || 0;
      const nonCachedInput = Math.max(0, (data.promptTokens || 0) - cachedTokens);
      const inputCost = totalTokens > 0 ? nonCachedInput * (totalCost / totalTokens) : 0;
      const cachedCost = totalTokens > 0 ? cachedTokens * (totalCost / totalTokens) : 0;
      const outputCost = totalTokens > 0 ? (data.completionTokens || 0) * (totalCost / totalTokens) : 0;
      return { ...data, key, totalTokens, totalCost, inputCost, cachedCost, outputCost, pending: pendingMap[key] || 0 };
    })
    .sort((a, b) => {
      let valA = a[sortBy];
      let valB = b[sortBy];
      if (typeof valA === "string") valA = valA.toLowerCase();
      if (typeof valB === "string") valB = valB.toLowerCase();
      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
}

function getGroupKey(item, keyField) {
  switch (keyField) {
    case "rawModel": return item.rawModel || "Unknown Model";
    case "accountName": return item.accountName || `Account ${item.connectionId?.slice(0, 8)}...` || "Unknown Account";
    case "keyName": return item.apiKeyMasked ? `${item.keyName} (${item.apiKeyMasked})` : item.keyName || "Unknown Key";
    case "endpoint": return item.endpoint || "Unknown Endpoint";
    default: return item[keyField] || "Unknown";
  }
}

function groupDataByKey(data, keyField) {
  if (!Array.isArray(data)) return [];
  const groups = {};
  data.forEach((item) => {
    const gk = getGroupKey(item, keyField);
    if (!groups[gk]) {
      groups[gk] = {
        groupKey: gk,
        summary: { requests: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, totalTokens: 0, cost: 0, inputCost: 0, cachedCost: 0, outputCost: 0, lastUsed: null, pending: 0 },
        items: [],
      };
    }
    const s = groups[gk].summary;
    s.requests += item.requests || 0;
    s.promptTokens += item.promptTokens || 0;
    s.completionTokens += item.completionTokens || 0;
    s.cachedTokens += item.cachedTokens || 0;
    s.totalTokens += item.totalTokens || 0;
    s.cost += item.cost || 0;
    s.inputCost += item.inputCost || 0;
    s.cachedCost += item.cachedCost || 0;
    s.outputCost += item.outputCost || 0;
    s.pending += item.pending || 0;
    if (item.lastUsed && (!s.lastUsed || new Date(item.lastUsed) > new Date(s.lastUsed))) {
      s.lastUsed = item.lastUsed;
    }
    groups[gk].items.push(item);
  });
  return Object.values(groups);
}

const MODEL_COLUMNS = [
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last", align: "right" },
];

const ACCOUNT_COLUMNS = [
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "accountName", label: "Account" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last", align: "right" },
];

const API_KEY_COLUMNS = [
  { field: "keyName", label: "API Key Name" },
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last", align: "right" },
];

const ENDPOINT_COLUMNS = [
  { field: "endpoint", label: "Endpoint" },
  { field: "rawModel", label: "Model" },
  { field: "provider", label: "Provider" },
  { field: "requests", label: "Requests", align: "right" },
  { field: "lastUsed", label: "Last", align: "right" },
];

const TABLE_OPTIONS = [
  { value: "model", label: "Usage by Model" },
  { value: "account", label: "Usage by Account" },
  { value: "apiKey", label: "Usage by API Key" },
  { value: "endpoint", label: "Usage by Endpoint" },
];

export default function UsageStats({ period }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const sortBy = searchParams.get("sortBy") || "rawModel";
  const sortOrder = searchParams.get("sortOrder") || "asc";

  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const [tableView, setTableView] = useState("model");
  const [viewMode, setViewMode] = useState("costs");
  const [providers, setProviders] = useState(null);
  const [providerError, setProviderError] = useState(false);

  // Realtime feed: recent requests, active requests, and this period's totals
  const live = useUsageStream(period);
  const liveSummary = live?.summary || null;

  // Fetch connected providers once, deduplicate by provider type
  // Always include noAuth free providers (e.g. opencode) regardless of connections
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      fetch("/api/providers", { signal }).then((r) => {
        if (!r.ok) throw new Error("Could not load providers");
        return r.json();
      }),
      fetch("/api/provider-nodes", { signal }).then((r) => r.ok ? r.json() : null).catch(() => null),
    ])
      .then(([d, nodesData]) => {
        if (signal.aborted) return;
        // Build node name lookup for custom providers
        const nodeNameMap = {};
        for (const node of (nodesData?.nodes || [])) {
          nodeNameMap[node.id] = node.name;
        }
        const seen = new Set();
        const unique = (d?.connections || []).filter((c) => {
          if (!c.provider || c.isActive === false) return false;
          if (!isLLMProvider(c.provider)) return false;
          if (AI_PROVIDERS[c.provider]?.hidden) return false;
          if (seen.has(c.provider)) return false;
          seen.add(c.provider);
          return true;
        }).map((c) => ({
          ...c,
          nodeName: nodeNameMap[c.provider] || null,
        }));
        const noAuthProviders = Object.values(FREE_PROVIDERS)
          .filter((p) => p.noAuth && !p.hidden && !seen.has(p.id) && isLLMProvider(p.id))
          .map((p) => ({ provider: p.id, name: p.name }));
        setProviders([...unique, ...noAuthProviders]);
      })
      .catch(() => { if (!signal.aborted) setProviderError(true); });
    return () => controller.abort();
  }, []);

  // Fetch filtered stats via REST when period changes
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/usage/stats?period=${period}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("Could not load usage statistics");
        return r.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ period, retry, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ period, retry, data: null });
      });
    return () => controller.abort();
  }, [period, retry]);

  const toggleSort = useCallback((tableType, field) => {
    const params = new URLSearchParams(searchParams.toString());
    if (params.get("sortBy") === field) {
      params.set("sortOrder", params.get("sortOrder") === "asc" ? "desc" : "asc");
    } else {
      params.set("sortBy", field);
      params.set("sortOrder", "asc");
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [searchParams, router]);

  const settled = result?.period === period && result.retry === retry;
  // The stream's initial breakdown is all-time, not the selected period.
  const effectiveStats = (settled && result.data) || (period === "all" ? live?.stats : null);
  const recentRequests = live?.recentRequests ?? effectiveStats?.recentRequests ?? EMPTY;
  const activeRequests = live?.activeRequests ?? effectiveStats?.activeRequests ?? EMPTY;

  // Compute active table data
  const activeTableConfig = useMemo(() => {
    if (!effectiveStats) return null;
    switch (tableView) {
      case "model": {
        const pendingMap = effectiveStats.pending?.byModel || {};
        return {
          columns: MODEL_COLUMNS,
          groupedData: groupDataByKey(sortData(effectiveStats.byModel, pendingMap, sortBy, sortOrder), "rawModel"),
          storageKey: "usage-stats:expanded-models",
          emptyMessage: "No usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-right">{fmt(group.summary.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td title={item.rawModel} className={`px-3 py-2.5 font-medium transition-colors ${item.pending > 0 ? "text-primary" : ""}`}>{item.rawModel}</td>
              <td className="px-3 py-2.5"><Badge variant={item.pending > 0 ? "primary" : "neutral"} size="sm">{item.provider}</Badge></td>
              <td className="px-3 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "account": {
        const pendingMap = {};
        if (effectiveStats?.pending?.byAccount) {
          Object.entries(effectiveStats.byAccount || {}).forEach(([accountKey, data]) => {
            const connPending = effectiveStats.pending.byAccount[data.connectionId];
            if (connPending) {
              const modelKey = data.provider ? `${data.rawModel} (${data.provider})` : data.rawModel;
              pendingMap[accountKey] = connPending[modelKey] || 0;
            }
          });
        }
        return {
          columns: ACCOUNT_COLUMNS,
          groupedData: groupDataByKey(sortData(effectiveStats.byAccount, pendingMap, sortBy, sortOrder), "accountName"),
          storageKey: "usage-stats:expanded-accounts",
          emptyMessage: "No account-specific usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-right">{fmt(group.summary.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td title={item.accountName || `Account ${item.connectionId?.slice(0, 8)}...`} className={`px-3 py-2.5 font-medium transition-colors ${item.pending > 0 ? "text-primary" : ""}`}>{item.accountName || `Account ${item.connectionId?.slice(0, 8)}...`}</td>
              <td title={item.rawModel} className={`px-3 py-2.5 font-medium transition-colors ${item.pending > 0 ? "text-primary" : ""}`}>{item.rawModel}</td>
              <td className="px-3 py-2.5"><Badge variant={item.pending > 0 ? "primary" : "neutral"} size="sm">{item.provider}</Badge></td>
              <td className="px-3 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "apiKey": {
        return {
          columns: API_KEY_COLUMNS,
          groupedData: groupDataByKey(sortData(effectiveStats.byApiKey, {}, sortBy, sortOrder), "keyName"),
          storageKey: "usage-stats:expanded-apikeys",
          emptyMessage: "No API key usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-right">{fmt(group.summary.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td title={item.apiKeyMasked || item.keyName} className="px-3 py-2.5 font-medium font-mono text-xs">{item.apiKeyMasked || item.keyName}</td>
              <td title={item.rawModel} className="px-3 py-2.5">{item.rawModel}</td>
              <td className="px-3 py-2.5"><Badge variant="neutral" size="sm">{item.provider}</Badge></td>
              <td className="px-3 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
      case "endpoint":
      default: {
        return {
          columns: ENDPOINT_COLUMNS,
          groupedData: groupDataByKey(sortData(effectiveStats.byEndpoint, {}, sortBy, sortOrder), "endpoint"),
          storageKey: "usage-stats:expanded-endpoints",
          emptyMessage: "No endpoint usage recorded yet.",
          renderSummaryCells: (group) => (
            <>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-text-muted">—</td>
              <td className="px-3 py-2.5 text-right">{fmt(group.summary.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(group.summary.lastUsed)}</td>
            </>
          ),
          renderDetailCells: (item) => (
            <>
              <td title={item.endpoint} className="px-3 py-2.5 font-medium font-mono text-sm">{item.endpoint}</td>
              <td title={item.rawModel} className="px-3 py-2.5">{item.rawModel}</td>
              <td className="px-3 py-2.5"><Badge variant="neutral" size="sm">{item.provider}</Badge></td>
              <td className="px-3 py-2.5 text-right">{fmt(item.requests)}</td>
              <td className="px-3 py-2.5 text-right text-text-muted whitespace-nowrap">{fmtTime(item.lastUsed)}</td>
            </>
          ),
        };
      }
    }
  }, [effectiveStats, tableView, sortBy, sortOrder]);

  if (!effectiveStats) return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
      {settled ? (
        <>
          <p role="alert">Could not load usage statistics.</p>
          <button type="button" onClick={() => setRetry((count) => count + 1)} className="min-h-11 rounded-lg border border-border px-4 font-medium text-text-main hover:bg-bg-alt">Retry</button>
        </>
      ) : <p role="status">Loading usage statistics…</p>}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <OverviewCards stats={{ ...effectiveStats, ...(liveSummary || {}) }} />

      {/* Provider topology + Recent Requests */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid min-w-0 grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <ProviderTopology
              providers={providers ?? EMPTY}
              loading={!providers && !providerError}
              failed={providerError}
              activeRequests={activeRequests}
              lastProvider={recentRequests[0]?.provider || ""}
              errorProvider={live?.errorProvider ?? effectiveStats.errorProvider ?? ""}
            />
            <RecentRequests requests={recentRequests} />
          </div>
          <LiveStats
            requests={recentRequests}
            pending={effectiveStats.pending || {}}
            activeRequests={activeRequests}
          />
        </div>

      {/* Token / Cost chart - sync period */}
      <UsageChart period={period} />

      {/* Provider and model breakdown charts */}
      {(effectiveStats.byProvider || effectiveStats.byModel) && (
        <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2">
          <ProviderBarChart byProvider={effectiveStats.byProvider} />
          <TopModelsChart byModel={effectiveStats.byModel} />
        </div>
      )}

      {/* Table with dropdown selector */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <select
            aria-label="Group usage by"
            value={tableView}
            onChange={(e) => setTableView(e.target.value)}
            className="min-h-11 w-full cursor-pointer rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-main sm:w-auto"
          >
            {TABLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <div role="group" aria-label="Usage table metric" className="grid grid-cols-2 items-center gap-1 rounded-xl border border-border bg-bg-alt p-1 sm:flex">
            <button
              onClick={() => setViewMode("costs")}
              aria-pressed={viewMode === "costs"}
              className={`min-h-11 rounded-lg px-3 text-sm font-medium ${viewMode === "costs" ? "bg-surface text-brand-800 dark:text-brand-200" : "text-text-muted hover:text-text-main"}`}
            >
              Costs
            </button>
            <button
              onClick={() => setViewMode("tokens")}
              aria-pressed={viewMode === "tokens"}
              className={`min-h-11 rounded-lg px-3 text-sm font-medium ${viewMode === "tokens" ? "bg-surface text-brand-800 dark:text-brand-200" : "text-text-muted hover:text-text-main"}`}
            >
              Tokens
            </button>
          </div>
        </div>
        {activeTableConfig && (
          <UsageTable
            key={activeTableConfig.storageKey}
            title=""
            columns={activeTableConfig.columns}
            groupedData={activeTableConfig.groupedData}
            tableType={tableView}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onToggleSort={toggleSort}
            viewMode={viewMode}
            storageKey={activeTableConfig.storageKey}
            renderSummaryCells={activeTableConfig.renderSummaryCells}
            renderDetailCells={activeTableConfig.renderDetailCells}
            emptyMessage={activeTableConfig.emptyMessage}
          />
        )}
      </div>
    </div>
  );
}
