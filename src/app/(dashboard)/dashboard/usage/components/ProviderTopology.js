"use client";

import { memo, useId, useState } from "react";
import Image from "next/image";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import styles from "./ProviderTopology.module.css";

const SLOTS = [[1, 2], [3, 2], [2, 1], [2, 3], [1, 1], [3, 1], [1, 3], [3, 3]];
const numbers = new Intl.NumberFormat();

export default memo(function ProviderTopology({ providers, pendingByModel, lastProvider, loading, failed }) {
  const headingId = useId();
  const [paused, setPaused] = useState(false);
  const counts = new Map();
  let total = 0;
  for (const [model, count] of Object.entries(pendingByModel || {})) {
    if (count <= 0) continue;
    const id = model.match(/ \(([^()]+)\)$/)?.[1].toLowerCase() || "unknown";
    counts.set(id, (counts.get(id) || 0) + count);
    total += count;
  }

  const lastId = lastProvider.toLowerCase();
  const connected = new Map(providers.map((item) => [item.provider.toLowerCase(), item]));
  const visible = new Set([...counts.keys(), ...(lastId ? [lastId] : [])]);
  const ids = [...visible].sort();
  // ponytail: keep fixed radial slots where labels fit, then stack instead of solving collisions.
  const radial = ids.length <= SLOTS.length;
  const routes = ids.map((id, index) => {
    const item = connected.get(id);
    const config = AI_PROVIDERS[id];
    const count = counts.get(id) || 0;
    return {
      id,
      slot: SLOTS[index],
      count,
      status: count ? "active" : "last",
      color: config?.color || "var(--color-info)",
      name: item?.nodeName || config?.name || item?.name || (id === "unknown" ? "Unknown provider" : id),
      initials: config?.textIcon || id.slice(0, 2).toUpperCase(),
    };
  });

  return (
    <section aria-labelledby={headingId} className="flex min-h-56 min-w-0 flex-col rounded-2xl border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-2 sm:px-5">
        <div className="py-1">
          <h2 id={headingId} className="text-sm font-semibold text-text-main">Provider routes</h2>
          <p className="mt-0.5 text-xs text-text-muted">Live traffic, independent of the selected period.</p>
        </div>
        {routes.length > 0 && (
          <button type="button" className={styles.motionButton} onClick={() => setPaused(!paused)}>
            {paused ? "Resume motion" : "Pause motion"}
          </button>
        )}
      </header>
      <div className={styles.frame}>
        <div className={`${styles.map} ${radial && routes.length ? styles.radial : ""}`} data-spread={routes.length > 2} data-paused={paused}>
          <div className={styles.router}>
            <Image src="/favicon.svg" alt="" width={28} height={28} />
            <div>
              <span className="block text-sm font-semibold text-text-main">9Router</span>
              <span className={styles.total}>{numbers.format(total)} concurrent total</span>
            </div>
          </div>
          {radial && routes.length > 0 && (
            <svg aria-hidden="true" className={styles.radialLinks} viewBox={`0 0 300 ${routes.length > 2 ? 300 : 100}`} preserveAspectRatio="none">
              {routes.map(({ id, status, color, slot: [col, row] }) => {
                const center = routes.length > 2 ? 150 : 50;
                const points = { x1: 150, y1: center, x2: col * 100 - 50, y2: routes.length > 2 ? row * 100 - 50 : center };
                return (
                  <g key={id} data-status={status} style={{ "--route-color": color }}>
                    <line className={styles.rail} {...points} vectorEffect="non-scaling-stroke" />
                    <line className={styles.signal} {...points} pathLength="100" vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })}
            </svg>
          )}
          {routes.length ? (
            <ul role="list" aria-label="Visible provider routes" className={styles.routes}>
              {routes.map(({ id, name, count, status, color, initials, slot }) => (
                <li key={id} data-status={status} className={styles.route} style={{ "--route-color": color, "--slot": slot && `${routes.length > 2 ? slot[1] : 1} / ${slot[0]}` }}>
                  <svg aria-hidden="true" data-status={status} className={styles.branchLink} viewBox="0 0 28 100" preserveAspectRatio="none">
                    <path className={styles.branchTail} d="M 1 50 V 100" vectorEffect="non-scaling-stroke" />
                    <path className={styles.rail} d="M 1 0 V 38 Q 1 50 11 50 H 28" vectorEffect="non-scaling-stroke" />
                    <path className={styles.signal} d="M 1 0 V 38 Q 1 50 11 50 H 28" pathLength="100" vectorEffect="non-scaling-stroke" />
                  </svg>
                  <div className={styles.node}>
                    <span aria-hidden="true" className={styles.icon}>
                      <ProviderIcon providerId={id} alt="" size={20} fallbackText={initials} />
                    </span>
                    <div className="min-w-0">
                      <span className="block break-words text-sm font-semibold text-text-main">{name}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs font-medium">
                        <span className={count ? "text-success" : "text-warning"}>{count ? "Active" : "Last used"}</span>
                        <span className="tabular-nums text-text-muted">{numbers.format(count)} concurrent</span>
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p role={loading ? "status" : undefined} className="px-2 pb-1 pt-4 text-center text-xs text-text-muted">
              {loading ? "Loading provider routes…" : "No active or recently used providers."}
            </p>
          )}
        </div>
        {failed && <p role="status" className="px-2 pt-2 text-center text-xs text-text-muted">Connected provider names could not be loaded.</p>}
      </div>
    </section>
  );
});
