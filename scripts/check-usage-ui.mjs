import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Run against a local test instance: TEST_PASSWORD=... node scripts/check-usage-ui.mjs
const baseURL = process.env.TEST_URL || "http://127.0.0.1:20139";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 }, colorScheme: "light", reducedMotion: "reduce", locale: "en-US" });
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const login = await page.request.post("/api/auth/login", { data: { password: process.env.TEST_PASSWORD } });
  assert.equal(login.status(), 200, "test instance login");

  const recent = [
    { provider: "openai", model: "example-model", timestamp: "2026-01-01T10:15:00Z", promptTokens: 42, completionTokens: 4, cachedTokens: 24, status: "ok" },
    { provider: "openai", model: "failed-example", timestamp: "2026-01-01T10:14:00Z", promptTokens: 4, completionTokens: 0, cachedTokens: 0, status: "error" },
  ];
  await page.addInitScript(() => {
    window.EventSource = class extends EventSource {
      constructor(url, options) {
        super(url, options);
        if (url.startsWith("/api/usage/stream?")) {
          window.usageStream = this;
          this.addEventListener("message", () => this.close(), { once: true });
        }
      }
    };
  });
  let failStats = false;
  const pendingByModel = { "chat (ANTHROPIC)": 2, "reasoning (anthropic)": 3, "flash (gemini)": 1 };
  const group = (model) => ({ rawModel: model, provider: "openai", requests: 1, promptTokens: 42, completionTokens: 4, cost: 0.1 });
  const breakdown = (period) => ({ byModel: { example: group(`${period}-only-model`) }, byProvider: {}, pending: { byModel: pendingByModel } });
  await page.route("**/api/providers", (route) => route.fulfill({ json: { connections: ["openai", "anthropic", "gemini"].map((provider) => ({ provider, isActive: true })) } }));
  await page.route("**/api/provider-nodes", (route) => route.fulfill({ json: { nodes: [] } }));
  await page.route("**/api/usage/stats?*", (route) => {
    const period = new URL(route.request().url()).searchParams.get("period");
    return route.fulfill({ status: failStats ? 500 : 200, json: { ...breakdown(period), totalRequests: 1, recentRequests: recent } });
  });
  await page.route("**/api/usage/stream?*", (route) => {
    const period = new URL(route.request().url()).searchParams.get("period");
    const payload = { type: "stats", period, stats: breakdown("all"), recentRequests: recent, summary: { totalRequests: 1 } };
    return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify(payload)}\n\n` });
  });
  await page.route("**/api/usage/chart?*", (route) => route.fulfill({ json: [
    { label: "10:00", tokens: 20, requests: 1, cost: 0.012 },
    { label: "11:00", tokens: 46, requests: 2, cost: 0.034 },
  ] }));

  await page.goto("/dashboard/usage");
  const routes = page.getByRole("region", { name: "Provider routes" });
  const initialTotal = routes.getByText("6 concurrent total", { exact: true });
  await initialTotal.waitFor();
  assert.equal(await routes.getByRole("listitem").count(), 2);
  assert.equal(await routes.getByText("Active", { exact: true }).count(), 2);
  await routes.getByRole("listitem").filter({ hasText: "Anthropic" }).getByText("5 concurrent", { exact: true }).waitFor();
  assert.equal(await routes.getByText("OpenAI", { exact: true }).count(), 0);
  assert.equal(await routes.getByText("Last used", { exact: true }).count(), 0);
  assert.equal(await routes.getByText("Idle", { exact: true }).count(), 0);
  assert.equal(await routes.locator("animateMotion, filter, .react-flow").count(), 0);
  const position = async (label) => routes.getByText(label, { exact: true }).evaluate((el) => {
    const { x, y } = el.getBoundingClientRect();
    return { x, y };
  });
  assert.ok((await position("Anthropic")).x < (await position("9Router")).x);
  assert.ok((await position("Gemini")).x > (await position("9Router")).x);
  assert.equal(await routes.locator('svg line[pathLength="100"]').count(), 2);
  const activeLine = routes.locator('svg line[pathLength="100"]').first();
  assert.equal(await activeLine.getAttribute("x1"), "150");
  assert.equal(await activeLine.getAttribute("x2"), "50");
  assert.equal(await activeLine.evaluate((el) => getComputedStyle(el).animationName), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const motion = await activeLine.evaluate((el) => {
    const style = getComputedStyle(el);
    const frames = el.getAnimations()[0].effect.getKeyframes();
    return [style.animationDuration, style.animationIterationCount, ...frames.map((frame) => parseFloat(frame.strokeDashoffset))];
  });
  assert.deepEqual(motion, ["0.42s", "infinite", 0, -100]);
  const pause = routes.getByRole("button", { name: "Pause motion" });
  await pause.press("Enter");
  assert.equal(await activeLine.evaluate((el) => getComputedStyle(el).animationName), "none");
  await routes.getByRole("button", { name: "Resume motion" }).press("Enter");
  assert.notEqual(await activeLine.evaluate((el) => getComputedStyle(el).animationName), "none");
  const recentTable = page.getByRole("region", { name: "Recent requests", exact: true });
  const okRow = recentTable.getByRole("row").filter({ hasText: "example-model" });
  const errorRow = recentTable.getByRole("row").filter({ hasText: "failed-example" });
  await okRow.getByText("Cache read: 24", { exact: true }).waitFor();
  await errorRow.getByText("Error", { exact: true }).waitFor();
  assert.equal(await errorRow.getByText("Cache read:").count(), 0);
  const colorCount = () => okRow.evaluate((row) => new Set(
    [...row.querySelectorAll(".text-brand-800, .text-success, .text-info")].map((el) => getComputedStyle(el).color),
  ).size);
  assert.equal(await colorCount(), 3);

  const totalsCounter = page.locator('dt:text-is("Requests") + dd > [aria-hidden=true]');
  const liveCounter = page.locator('span:text-is("In + Out") + span > [aria-hidden=true]');
  const counters = [
    [await totalsCounter.elementHandle(), 1, 20],
    [await liveCounter.elementHandle(), 50, 150],
  ];
  const emitUsage = (totalRequests, promptTokens, pending) => page.evaluate(({ totalRequests, promptTokens, recent, pending }) => {
    const send = (payload) => window.usageStream.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(payload) }));
    send({ type: "summary", period: "today", summary: { totalRequests } });
    send({ type: "events", pendingByModel: pending, recentRequests: [{ ...recent[0], promptTokens }, recent[1]] });
  }, { totalRequests, promptTokens, recent, pending });
  await emitUsage(20, 142, { "chat (anthropic)": 2 });
  await Promise.all(counters.map((args) => page.waitForFunction(([el, from, to]) => {
    const n = Number(el.textContent);
    return n > from && n < to;
  }, args, { timeout: 2_000 })));
  await totalsCounter.getByText("20", { exact: true }).waitFor();
  await liveCounter.getByText("150", { exact: true }).waitFor();
  await routes.getByText("2 concurrent total", { exact: true }).waitFor();
  assert.equal(await routes.getByText("Gemini", { exact: true }).count(), 0);
  for (const [width, models] of [
    [1440, ["openai", "groq"]],
    [390, ["openai", "groq"]],
    [1440, ["openai", "groq", "mistral", "deepseek", "openrouter", "codex", "qwen"]],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await emitUsage(20, 142, { ...pendingByModel, ...Object.fromEntries(models.map((id) => [`extra (${id})`, 1])) });
    await routes.getByText(`${6 + models.length} concurrent total`, { exact: true }).waitFor();
    await routes.evaluate((section, radial) => {
      const screen = (path, end = false) => path.getPointAtLength(end ? path.getTotalLength() : 0).matrixTransform(path.getScreenCTM());
      const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= 1;
      const inside = (p, r) => p.x >= r.left - 1 && p.x <= r.right + 1 && p.y >= r.top - 1 && p.y <= r.bottom + 1;
      const router = [...section.querySelectorAll("span")].find((el) => el.textContent === "9Router").parentElement.parentElement.getBoundingClientRect();
      const rows = [...section.querySelectorAll("li")];
      const radialRails = [...section.querySelectorAll("g > line:first-child")];
      let previous;
      for (const [i, row] of rows.entries()) {
        const card = row.querySelector(":scope > div").getBoundingClientRect();
        const [tail, branch] = row.querySelectorAll("path");
        const rail = radial ? radialRails[i] : branch;
        if (!inside(screen(rail, true), card)) throw Error(`Route ${i + 1} misses its provider`);
        if (radial || i === 0) {
          if (!inside(screen(rail), router)) throw Error(`Route ${i + 1} misses 9Router`);
        } else if (!close(screen(previous, true), screen(branch))) {
          throw Error(`Gap between branches ${i} and ${i + 1}`);
        }
        if (!radial && i < rows.length - 1 && !branch.isPointInStroke(tail.getPointAtLength(0))) {
          throw Error(`Branch ${i + 1} has a gap before its lower connector`);
        }
        previous = tail;
      }
    }, width === 1440 && models.length === 2);
  }
  await emitUsage(20, 142, {});
  await routes.getByText("No requests in flight.").waitFor();
  assert.equal(await routes.locator('svg [pathLength="100"]').count(), 0);
  assert.equal(await pause.count(), 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await emitUsage(30, 242, {});
  await page.getByRole("definition").locator(".sr-only", { hasText: /^30$/ }).waitFor({ state: "attached" });
  assert.equal(await totalsCounter.textContent(), "30");
  assert.equal(await liveCounter.textContent(), "250");
  await routes.getByText("0 concurrent total", { exact: true }).waitFor();
  assert.equal(await routes.getByRole("listitem").count(), 0);
  await page.getByRole("table").filter({ hasText: "today-only-model" }).waitFor();
  await page.getByLabel("Period", { exact: true }).selectOption("7d");
  await page.getByRole("table").filter({ hasText: "7d-only-model" }).waitFor();
  assert.equal(await page.getByRole("table").filter({ hasText: "all-only-model" }).count(), 0);

  const trend = page.getByRole("group", { name: "Usage trend metric" });
  for (const [name, color] of [["Requests", "#14b8a6"], ["Cost", "#f59e0b"], ["Tokens", "#6366f1"]]) {
    const button = trend.getByRole("button", { name, exact: true });
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    await page.locator(`.recharts-area-curve[stroke="${color}"]`).waitFor();
  }
  await page.getByRole("group", { name: "Usage table metric" }).getByRole("button", { name: "Tokens" }).click();
  await page.getByLabel("Group usage by").selectOption("endpoint");
  await page.getByText("No endpoint usage recorded yet.").waitFor();
  failStats = true;
  await page.getByLabel("Period", { exact: true }).selectOption("30d");
  await page.getByRole("alert").filter({ hasText: "Could not load usage statistics" }).waitFor();
  failStats = false;
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await initialTotal.waitFor();

  await page.getByRole("button", { name: "Details", exact: true }).click();
  await page.waitForURL("**/dashboard/usage?tab=details");
  await page.getByLabel("Start Date").fill("2026-01-01T10:00");
  await page.getByRole("button", { name: "Clear Filters" }).click();
  assert.equal(await page.getByLabel("Start Date").inputValue(), "");
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await initialTotal.waitFor();
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const region of [routes, recentTable.getByRole("region", { name: "Recent request rows" }), page.locator("main .lg-scroll-region")]) {
      const overflow = await region.evaluate((el) => {
        if (el.scrollWidth <= el.clientWidth + 1) return [];
        const right = el.getBoundingClientRect().right;
        return [el.className, ...[...el.querySelectorAll("*")].filter((node) => node.getBoundingClientRect().right > right + 1 && !node.closest('.overflow-x-auto')).slice(0, 10).map((node) => `${node.tagName} ${node.getAttribute('class')}`)];
      });
      assert.deepEqual(overflow, [], `horizontal overflow at ${width}px`);
    }
  }
  assert.ok((await position("Anthropic")).y > (await position("9Router")).y);
  assert.ok((await position("Gemini")).y > (await position("Anthropic")).y);
  const mobileLine = routes.locator('li path[pathLength="100"]').first();
  assert.notEqual(await mobileLine.evaluate((el) => getComputedStyle(el).stroke), "none");
  assert.equal(await mobileLine.evaluate((el) => getComputedStyle(el).animationName), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.notEqual(await mobileLine.evaluate((el) => getComputedStyle(el).animationName), "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await drawer.waitFor();
  await page.keyboard.press("Shift+Tab");
  assert.ok(await drawer.evaluate((el) => el.contains(document.activeElement)));
  await page.keyboard.press("Escape");
  assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  for (const mode of ["dark", "light"]) {
    const toggle = page.getByRole("button", { name: `Switch to ${mode} mode` });
    await toggle.click();
    assert.equal(await page.locator("html").evaluate((el) => el.classList.contains("dark")), mode === "dark");
    assert.ok(await routes.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(await colorCount(), 3);
  }
  await page.goto("/dashboard/providers");
  const directory = page.getByRole("search", { name: "Provider directory" });
  const search = directory.getByLabel("Search providers");
  const status = directory.getByLabel("Connection status");
  await search.fill("no-such-provider-test");
  const empty = page.getByText("No providers match your search or filters");
  await empty.waitFor();
  await directory.getByRole("button", { name: "Clear provider search" }).press("Enter");
  assert.equal(await search.inputValue(), "");
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await empty.waitFor({ state: "hidden" });
  await status.selectOption("inactive");
  await empty.waitFor();
  await status.selectOption("all");
  await empty.waitFor({ state: "hidden" });
  assert.equal(await page.locator("main > header").getByLabel("Search providers").count(), 0);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await search.fill("no-such-provider-test");
    assert.ok(await directory.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `Providers toolbar overflow at ${width}px`);
    for (const control of [search, status, directory.getByRole("button", { name: "Clear provider search" })]) {
      const rect = await control.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.width >= 44 && rect.height >= 44 && rect.x + rect.width <= width, `Clipped Providers control at ${width}px`);
    }
  }
  assert.deepEqual(errors, []);
  console.log("Usage UI: live route statuses, period isolation, retry, metrics, view tabs, 320–1440px, drawer keyboard and both themes passed.");
  console.log("Providers UI: in-page search, clear with keyboard focus, status filter and controls at 320–1440px passed.");
} finally {
  await browser.close();
}
