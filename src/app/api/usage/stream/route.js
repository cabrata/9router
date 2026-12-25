import { getUsageStats, getActiveRequests, getRealtimeSummary, getActiveProviders, statsEmitter } from "@/lib/usageDb";

export const dynamic = "force-dynamic";

const VALID_PERIODS = new Set(["today", "24h", "7d", "30d", "60d", "all"]);

// Keep in sync with getRealtimeSummary's window rules (periods whose cached
// totals can be patched by one row; the others must be re-read).
const patchable = (period, ts) => {
  if (period === "24h") return ts >= Date.now() - 86400000;
  if (period === "today") {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return ts >= start.getTime();
  }
  return true;
};

const addRow = (summary, row) => {
  summary.totalRequests += 1;
  summary.totalPromptTokens += row.promptTokens || 0;
  summary.totalCompletionTokens += row.completionTokens || 0;
  summary.totalCachedTokens += row.cachedTokens || 0;
  summary.totalCost += row.cost || 0;
  return summary;
};

/**
 * Realtime usage feed.
 *
 * `?period=` selects the totals slice carried by each push. Messages:
 *   stats    - full getUsageStats() payload (on connect and on `update` events)
 *   events   - lightweight activeRequests/recentRequests (on `pending` events)
 *   summary  - period totals (on `update` events and period switches)
 *   live     - one just-written row, already applied to `summary`
 *   activity - event: activity, provider ids with a request in flight
 */
export async function GET(request) {
  const signal = request?.signal;
  const searchParams = new URL(request?.url || "http://localhost").searchParams;
  const periodParam = searchParams.get("period") || "today";
  const encoder = new TextEncoder();
  const state = {
    closed: false,
    keepalive: null,
    controller: null,
    period: VALID_PERIODS.has(periodParam) ? periodParam : "today",
    summary: null,
  };

  const enqueue = (payload) => {
    if (state.closed) return;
    state.controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  };

  const cleanup = () => {
    if (state.closed) return;
    state.closed = true;
    signal?.removeEventListener("abort", onAbort);
    statsEmitter.off("update", pushSummary);
    statsEmitter.off("pending", pushEvents);
    statsEmitter.off("live", onLive);
    statsEmitter.off("activity", sendActivity);
    clearInterval(state.keepalive);
  };

  const onAbort = () => {
    if (state.closed) return;
    cleanup();
    state.controller.close();
  };

  const fail = (error) => {
    if (state.closed) return;
    cleanup();
    state.controller.error(error);
  };

  const sendActivity = () => {
    if (state.closed) return;
    try {
      state.controller.enqueue(encoder.encode(`event: activity\ndata: ${JSON.stringify(getActiveProviders())}\n\n`));
    } catch (error) {
      fail(error);
    }
  };

  const pushStats = async () => {
    if (state.closed) return;
    try {
      const stats = await getUsageStats();
      if (state.closed) return;
      state.summary = await getRealtimeSummary(state.period);
      enqueue({
        type: "stats",
        period: state.period,
        stats,
        activeRequests: stats.activeRequests || [],
        recentRequests: stats.recentRequests || [],
        errorProvider: stats.errorProvider || "",
        summary: state.summary,
      });
    } catch (error) {
      fail(error);
    }
  };

  const pushSummary = async () => {
    if (state.closed) return;
    try {
      state.summary = await getRealtimeSummary(state.period);
      enqueue({ type: "summary", period: state.period, summary: state.summary });
    } catch (error) {
      fail(error);
    }
  };

  const pushEvents = async () => {
    if (state.closed) return;
    try {
      const { activeRequests, recentRequests, errorProvider, pendingByModel } = await getActiveRequests();
      enqueue({ type: "events", activeRequests, recentRequests, errorProvider, pendingByModel });
    } catch (error) {
      fail(error);
    }
  };

  const onLive = (row) => {
    if (state.closed) return;
    // Patch the cached totals for a fast tick; the following `update` event
    // re-reads from the DB, so unpatched windows stay correct.
    const ts = new Date(row.timestamp).getTime();
    const summary = state.summary && patchable(state.period, ts) && ts <= Date.now()
      ? addRow({ ...state.summary }, row)
      : null;
    enqueue({ type: "live", period: state.period, row, summary });
  };

  return new Response(
    new ReadableStream({
      async start(controller) {
        state.controller = controller;
        // Next.js can signal a disconnect without calling the stream's cancel().
        if (signal?.aborted) return onAbort();
        signal?.addEventListener("abort", onAbort, { once: true });
        // The small activity frame must not wait for batched usage totals.
        statsEmitter.on("activity", sendActivity);
        sendActivity();
        await pushStats();
        if (state.closed) return;
        statsEmitter.on("update", pushSummary);
        statsEmitter.on("pending", pushEvents);
        statsEmitter.on("live", onLive);
        state.keepalive = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch (error) {
            fail(error);
          }
        }, 25000);
      },
      cancel() {
        cleanup();
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    }
  );
}
