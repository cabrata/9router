"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { CardSkeleton, SegmentedControl } from "@/shared/components";
import dynamic from "next/dynamic";
import UsageStats from "@/shared/components/UsageStats";

const RequestDetailsTab = dynamic(() => import("./components/RequestDetailsTab"), { loading: () => <CardSkeleton /> });
const RequestLogger = dynamic(() => import("@/shared/components/RequestLogger"), { loading: () => <CardSkeleton /> });

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "60d", label: "Last 60 days" },
  { value: "all", label: "All time" },
];
const VIEWS = [{ value: "overview", label: "Overview" }, { value: "details", label: "Details" }];

export default function UsagePage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [period, setPeriod] = useState("today");

  const tabFromUrl = searchParams.get("tab");
  const activeTab = tabFromUrl && ["overview", "logs", "details"].includes(tabFromUrl)
    ? tabFromUrl
    : "overview";

  const handleTabChange = (value) => {
    if (value === activeTab) return;
    const params = new URLSearchParams(searchParams);
    params.set("tab", value);
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="flex min-w-0 flex-col gap-6 px-1 sm:px-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <SegmentedControl
          options={VIEWS}
          value={activeTab}
          onChange={handleTabChange}
          ariaLabel="Usage view"
          size="lg"
        />
        {activeTab === "overview" && (
          <div className="flex w-full items-center gap-2 text-sm text-text-muted sm:w-auto">
            <label htmlFor="usage-period">Period</label>
            <select id="usage-period" value={period} onChange={(event) => setPeriod(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 font-medium text-text-main sm:flex-none">
              {PERIODS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        )}
      </div>

      {activeTab === "overview" && <UsageStats period={period} />}
      {activeTab === "logs" && <RequestLogger />}
      {activeTab === "details" && <RequestDetailsTab />}
    </div>
  );
}
