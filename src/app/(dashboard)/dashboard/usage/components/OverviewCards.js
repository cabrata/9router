"use client";

import PropTypes from "prop-types";
import CountUp from "./CountUp";

const numbers = new Intl.NumberFormat();
const fmt = (n) => numbers.format(Math.round(n || 0));
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function StatCard({ label, value, format, className = "", color = "text-text-main", footnote }) {
  return (
    <div className={`min-w-0 bg-surface px-3 py-3 sm:px-4 ${className}`}>
      <dt className="text-xs font-medium text-text-muted">{label}</dt>
      <dd className={`mt-1 break-words text-lg font-semibold tabular-nums xl:text-xl ${color}`}>
        <CountUp value={value} format={format} />
        {footnote && <span className="block text-xs font-normal text-text-muted">{footnote}</span>}
      </dd>
    </div>
  );
}

StatCard.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.number,
  format: PropTypes.func.isRequired,
  className: PropTypes.string,
  color: PropTypes.string,
  footnote: PropTypes.string,
};

export default function OverviewCards({ stats }) {
  return (
    <dl aria-label="Usage totals for selected period" className="grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-5">
      <StatCard label="Requests" value={stats.totalRequests} format={fmt} />
      <StatCard label="Input tokens" value={stats.totalPromptTokens} format={fmt} color="text-brand-800 dark:text-brand-200" />
      <StatCard label="Cached tokens" value={stats.totalCachedTokens} format={fmt} color="text-info" />
      <StatCard label="Output tokens" value={stats.totalCompletionTokens} format={fmt} color="text-success" />
      <StatCard
        label="Estimated cost"
        value={stats.totalCost}
        format={fmtCost}
        color="text-warning"
        className="col-span-2 md:col-span-1"
        footnote="Not actual billing"
      />
    </dl>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
};
