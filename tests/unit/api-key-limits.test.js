import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const originalDataDir = process.env.DATA_DIR;
let tempDir, db, logs, requestLog;

const requestFor = (key) => new Request("http://localhost/api/v1/chat/completions", {
  method: "POST",
  headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
  body: JSON.stringify({ model: "test/model" }),
});

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-key-limits-"));
  process.env.DATA_DIR = tempDir;
  delete globalThis._dbAdapter;
  delete globalThis.__9rKeyRequestState;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  logs = await import("@/lib/db/repos/requestLogsRepo.js");
  requestLog = await import("@/lib/requestLog.js");
  await db.initDb();
});

afterAll(() => {
  try { globalThis._dbAdapter?.instance?.close?.(); } catch {}
  delete globalThis._dbAdapter;
  delete globalThis.__9rKeyRequestState;
  fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("API key expiration and request limits", () => {
  it("attributes usage to the same key used for quota checks across auth formats", async () => {
    const { extractClientApiKey: extractApiKey } = await import("@/shared/utils/clientApiKey.js");
    const { getKeyAccessContext } = await import("@/sse/services/keyAccess.js");
    const { key } = await db.createApiKey("Auth formats", "test-machine", {
      limit: { type: "tokens", value: 1, reset: "never" },
    });
    const base = "http://localhost/api/v1/chat/completions";
    const requests = [
      new Request(base, { headers: { "x-goog-api-key": key } }),
      new Request(`${base}?key=${encodeURIComponent(key)}`),
    ];
    for (const request of requests) {
      expect(extractApiKey(request)).toBe(key);
      expect(await getKeyAccessContext(request)).toBeNull();
    }
    await db.saveRequestUsage({ provider: "openai", model: "gpt-4", apiKey: extractApiKey(requests[0]), tokens: { prompt_tokens: 1, completion_tokens: 0 }, status: "ok" });
    for (const request of requests) {
      expect((await getKeyAccessContext(request)).denied.status).toBe(429);
    }
  }, 15_000);

  it("combines key metadata, quotas and request controls across API writes and backups", async () => {
    const { GET, POST } = await import("@/app/api/keys/route.js");
    const { PUT } = await import("@/app/api/keys/[id]/route.js");
    const { checkKeyLimits } = await import("@/sse/services/keyAccess.js");
    const { getAdapter } = await import("@/lib/db/driver.js");
    const adapter = await getAdapter();
    const json = (body) => new Request("http://localhost/api/keys", { method: "POST", body: JSON.stringify(body) });
    const limit = { type: "tokens", value: 10, reset: "daily" };
    const expiredAt = "2090-01-01T00:00:00.000Z";
    const expiresAt = "2091-01-01T00:00:00.000Z";
    const created = await POST(json({ name: "  Limited  ", note: " Initial ", limit, expiredAt, expiresAt, rpm: 30, limitConcurrent: 2 }));
    expect(created.status).toBe(201);
    const { id, key } = await created.json();
    const ctx = { params: Promise.resolve({ id }) };
    const change = { note: " Updated ", allowedModels: ["test/model"], allowedEndpoints: ["chat"] };
    const updated = await PUT(json(change), ctx);
    expect(updated.status).toBe(200);
    const combined = { name: "Limited", note: "Updated", limit, expiredAt, expiresAt, rpm: 30, limitConcurrent: 2, allowedModels: change.allowedModels, allowedEndpoints: change.allowedEndpoints };
    expect((await updated.json()).key).toMatchObject(combined);
    expect((await PUT(json({ rpm: -1, limit }), ctx)).status).toBe(400);
    expect((await PUT(json({ rpm: 40, limit: { ...limit, value: 0 } }), ctx)).status).toBe(400);

    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
    adapter.run("INSERT INTO usageHistory(timestamp, apiKey, promptTokens, completionTokens, cost) VALUES (?, ?, 6, 4, 0.01), (?, ?, 90, 10, 5)", [now.toISOString(), key, yesterday, key]);
    expect(await db.getApiKeyPeriodUsage(key, "daily", now)).toEqual({ tokens: 10, cost: 0.01 });
    const listed = (await (await GET()).json()).keys.find((row) => row.id === id);
    expect(listed).toMatchObject({
      ...combined,
      monitoring: { activeRequests: 0, queuedRequests: 0 },
      limitStatus: { blocked: true, used: 10, expired: false, expiresAt: expiredAt },
    });
    const denied = await checkKeyLimits(listed, now);
    expect(denied.status).toBe(429);
    expect((await denied.json()).error.code).toBe("quota_exceeded");

    const dump = await db.exportDb();
    await db.importDb(dump);
    expect(await db.getApiKeyById(id)).toMatchObject(combined);
    expect(await db.validateApiKey(key)).toBe(true);
    const past = "2020-01-01T00:00:00.000Z";
    await db.updateApiKey(id, { expiresAt: past });
    expect(await db.validateApiKey(key)).toBe(false);
    await db.updateApiKey(id, { expiresAt: null, expiredAt: past });
    expect(await db.validateApiKey(key)).toBe(false);
  });

  it("validates, persists, exports, imports, and enforces expiration", async () => {
    expect(() => db.normalizeApiKeyLimits({ expiredAt: "tomorrow" })).toThrow(/ISO date-time/);
    expect(() => db.normalizeApiKeyLimits({ rpm: 1.5 })).toThrow(/integer/);
    expect(() => db.normalizeApiKeyLimits({ limitConcurrent: 1_000_001 })).toThrow(/1000000/);

    const expiredAt = "2020-01-01T00:00:00.000Z";
    const key = await db.createApiKey("expired", "machine", { expiredAt, limitConcurrent: 2, rpm: 3 });
    expect(await db.getApiKeyById(key.id)).toMatchObject({ expiredAt, limitConcurrent: 2, rpm: 3 });
    expect(await db.validateApiKey(key.key)).toBe(false);

    const denied = await requestLog.withRequestLog("chat", vi.fn())(requestFor(key.key));
    expect(denied.status).toBe(403);
    expect(await denied.text()).toContain("expired");

    const dump = await db.exportDb();
    await db.importDb(dump);
    expect(await db.getApiKeyById(key.id)).toMatchObject({ expiredAt, limitConcurrent: 2, rpm: 3 });
  });

  it("queues requests above the concurrency limit instead of rejecting them", async () => {
    const key = await db.createApiKey("queued", "machine", { limitConcurrent: 1 });
    let finishFirst;
    const gate = new Promise((resolve) => { finishFirst = resolve; });
    const first = requestLog.withRequestLog(
      "chat",
      async () => new Response(await gate.then(() => "first"), { status: 200 })
    )(requestFor(key.key));
    const started = [];
    const second = requestLog.withRequestLog("chat", async () => {
      started.push("second");
      return new Response("second", { status: 200 });
    })(requestFor(key.key));
    await new Promise((r) => setTimeout(r, 50));
    expect(started).toEqual([]);
    const queuedMonitoring = await logs.getApiKeyMonitoring(key.id);
    expect(queuedMonitoring.queuedRequests).toBe(1);
    finishFirst();
    expect(await (await first).text()).toBe("first");
    expect(await (await second).status).toBe(200);
    expect(started).toEqual(["second"]);
  });

  it("holds concurrency via streaming release and enforces RPM", async () => {
    const key = await db.createApiKey("limited", "machine", { limitConcurrent: 1, rpm: 2 });
    // Reserve one RPM slot in the past so the queue can grant the second request,
    // then the third request arrives over the RPM ceiling.
    let controllers = [];
    const handler = vi.fn(async () => new Response(new ReadableStream({
      start(controller) {
        controllers.push(controller);
        controller.enqueue(new TextEncoder().encode("open"));
      },
    })));
    const wrapped = requestLog.withRequestLog("chat", handler);

    const first = await wrapped(requestFor(key.key));
    expect((await logs.getApiKeyMonitoring(key.id)).activeRequests).toBe(1);
    const queuedPromise = wrapped(requestFor(key.key));
    await new Promise((r) => setTimeout(r, 50));
    expect((await logs.getApiKeyMonitoring(key.id)).queuedRequests).toBe(1);

    await first.body.cancel();
    const queued = await queuedPromise;
    expect(queued.status).toBe(200);
    controllers.at(-1).close();
    await queued.text();
    expect((await logs.getApiKeyMonitoring(key.id)).activeRequests).toBe(0);
    expect((await logs.getApiKeyMonitoring(key.id)).queuedRequests).toBe(0);

    const rpm = await wrapped(requestFor(key.key));
    expect(rpm.status).toBe(429);
    expect(rpm.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(await rpm.text()).toContain("requests-per-minute");

    await new Promise((resolve) => setTimeout(resolve, 20));
    const monitoring = await logs.getApiKeyMonitoring(key.id);
    expect(monitoring).toMatchObject({ activeRequests: 0, requestsLastMinute: 2 });
    expect(monitoring.requestsLast24h).toBeGreaterThanOrEqual(3);
    expect(monitoring.errorsLast24h).toBeGreaterThanOrEqual(1);
    expect(monitoring.lastRequestAt).toMatch(/^\d{4}-/);
  });
});
