"use client";

import { memo, useId } from "react";
import Image from "next/image";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS } from "@/shared/constants/providers";

const STATUS = {
  active: { label: "Active", color: "text-brand-800 dark:text-brand-200" },
  error: { label: "Error", color: "text-danger" },
  last: { label: "Last used", color: "text-warning" },
  idle: { label: "Idle", color: "text-text-muted" },
};

export default memo(function ProviderTopology({ providers, activeRequests, lastProvider, errorProvider, loading, failed }) {
  const headingId = useId();
  const activeProviders = new Set(activeRequests.map(({ provider }) => provider?.toLowerCase()));
  const activeCount = providers.filter(({ provider }) => activeProviders.has(provider.toLowerCase())).length;
  const lastId = lastProvider.toLowerCase();
  const errorId = errorProvider.toLowerCase();

  return (
    <section aria-labelledby={headingId} className="flex min-h-64 min-w-0 flex-col rounded-2xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3.5 sm:px-5">
        <h2 id={headingId} className="text-sm font-semibold text-text-main">Provider routes</h2>
        <p className="mt-0.5 text-xs text-text-muted">Live status, independent of the selected period.</p>
      </header>
      {loading || failed || providers.length === 0 ? (
        <p role={loading ? "status" : failed ? "alert" : undefined} className="my-auto px-4 py-8 text-center text-sm text-text-muted">
          {loading ? "Loading provider routes…" : failed ? "Could not load provider routes." : "No providers connected."}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-bg-alt px-3 py-2.5">
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <Image src="/favicon.svg" alt="" width={20} height={20} />
              9Router
            </span>
            <span className="text-xs tabular-nums text-text-muted">{activeCount} active / {providers.length} routes</span>
          </div>
          <ul aria-label="Provider connections" className="m-0 list-none p-0">
            {providers.map((item, index) => {
              const id = item.provider.toLowerCase();
              const config = AI_PROVIDERS[item.provider];
              const name = (config?.name !== item.provider && config?.name) || item.nodeName || item.name || item.provider;
              const status = activeProviders.has(id) ? "active" : id === errorId ? "error" : id === lastId ? "last" : "idle";
              const { label, color } = STATUS[status];
              return (
                <li key={item.provider} className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)]">
                  <span aria-hidden="true" className={`relative ml-5 ${color}`}>
                    <span className={`absolute left-0 top-0 w-px bg-text-muted/40 ${index === providers.length - 1 ? "bottom-1/2" : "bottom-0"}`} />
                    <span className="absolute inset-x-0 top-1/2 h-px bg-current" />
                  </span>
                  <div className={`flex min-h-11 min-w-0 items-center gap-2 px-2 py-1.5 ${index < providers.length - 1 ? "border-b border-border" : ""}`}>
                    <span aria-hidden="true" className="shrink-0">
                      <ProviderIcon providerId={item.provider} alt="" size={20} fallbackText={config?.textIcon || item.provider.slice(0, 2).toUpperCase()} />
                    </span>
                    <span className="min-w-0 flex-1 break-words text-sm font-medium">{name}</span>
                    <span className={`shrink-0 text-xs font-medium ${color}`}>{label}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
});
