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

const SLOTS = [[1, 2], [3, 2], [2, 1], [2, 3], [1, 1], [3, 1], [1, 3], [3, 3]];

function Branch({ routes, side }) {
  if (!routes.length) return null;
  return (
    <ul role="list" aria-label={`${side === "left" ? "First" : "More"} provider routes`} className={`${styles.branch} ${styles[side]}`}>
      {routes.map(({ item, name, status, slot }) => (
        <li key={item.provider} data-status={status} className={`${styles.route} ${STATUS[status].color}`} style={slot ? { "--slot": `${slot[1]} / ${slot[0]}` } : undefined}>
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
  // ponytail: use fixed radial slots where labels fit, and branches for larger maps.
  const radial = providers.length <= SLOTS.length;
  const routes = providers.map((item, index) => {
    const id = item.provider.toLowerCase();
    const config = AI_PROVIDERS[item.provider];
    return {
      item,
      slot: radial ? SLOTS[index] : null,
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
          <div className={`${styles.map} ${radial ? styles.radial : ""}`}>
            {radial && (
              <svg aria-hidden="true" className={styles.links} viewBox="0 0 300 300" preserveAspectRatio="none">
                {routes.map(({ item, slot: [col, row], status }) => (
                  <line key={item.provider} data-status={status} className={STATUS[status].color} x1="150" y1="150" x2={col * 100 - 50} y2={row * 100 - 50} vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
            )}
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
