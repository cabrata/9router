"use client";

import { memo, useId } from "react";
import Image from "next/image";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import styles from "./ProviderTopology.module.css";

const STATUS = {
  active: { label: "Active", color: "text-cyan-800 dark:text-cyan-300" },
  error: { label: "Error", color: "text-danger" },
  last: { label: "Last used", color: "text-warning" },
  idle: { label: "Idle", color: "text-text-muted" },
};

function Branch({ routes, side }) {
  if (!routes.length) return null;
  return (
    <ul aria-label={`${side === "left" ? "First" : "More"} provider routes`} className={`${styles.branch} ${styles[side]}`}>
      {routes.map(({ item, name, status }) => (
        <li key={item.provider} data-status={status} className={`${styles.route} ${STATUS[status].color}`}>
          <div className={styles.node}>
            <span aria-hidden="true" className="shrink-0">
              <ProviderIcon providerId={item.provider} alt="" size={20} fallbackText={AI_PROVIDERS[item.provider]?.textIcon || item.provider.slice(0, 2).toUpperCase()} />
            </span>
            <span className="min-w-0">
              <span className="block break-words text-sm font-medium text-text-main">{name}</span>
              <span className="block text-xs font-medium">{STATUS[status].label}</span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default memo(function ProviderTopology({ providers, activeRequests, lastProvider, errorProvider, loading, failed }) {
  const headingId = useId();
  const activeProviders = new Set(activeRequests.map(({ provider }) => provider?.toLowerCase()));
  const lastId = lastProvider.toLowerCase();
  const errorId = errorProvider.toLowerCase();
  const routes = providers.map((item) => {
    const id = item.provider.toLowerCase();
    const config = AI_PROVIDERS[item.provider];
    return {
      item,
      name: (config?.name !== item.provider && config?.name) || item.nodeName || item.name || item.provider,
      status: activeProviders.has(id) ? "active" : id === errorId ? "error" : id === lastId ? "last" : "idle",
    };
  });
  const activeCount = routes.filter(({ status }) => status === "active").length;
  const midpoint = Math.floor(routes.length / 2);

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
        <div className={styles.frame}>
          <div className={styles.map}>
            <div className={styles.router}>
              <Image src="/favicon.svg" alt="" width={22} height={22} />
              <span className="text-sm font-semibold">9Router</span>
              <span className="text-xs tabular-nums text-text-muted">{activeCount} active / {routes.length} {routes.length === 1 ? "route" : "routes"}</span>
            </div>
            <Branch routes={routes.slice(0, midpoint)} side="left" />
            <Branch routes={routes.slice(midpoint)} side="right" />
          </div>
        </div>
      )}
    </section>
  );
});
