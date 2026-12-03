import { afterEach, expect, it, vi } from "vitest";
import { pingModelByKind } from "../../src/app/api/models/test/ping.js";

vi.mock("@/lib/localDb", () => ({ getApiKeys: async () => [] }));
vi.mock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "test-token" }));
vi.mock("@/shared/constants/config", () => ({ UPDATER_CONFIG: { appPort: 20128 } }));
vi.mock("@/shared/constants/providers.js", () => ({ resolveProviderId: () => null }));
vi.mock("open-sse/config/providerModels.js", () => ({ getModelMeta: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ["http://10.3.2.9:20128/", "http://10.3.2.9:20128"],
  [undefined, "http://127.0.0.1:20129"],
])("sends the model probe to the configured 9Router origin (%s)", async (configured, origin) => {
  vi.stubEnv("BASE_URL", configured);
  vi.stubEnv("PORT", "20129");
  const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: "ok" } }] }));
  vi.stubGlobal("fetch", fetch);

  expect(await pingModelByKind("test/model", "llm")).toMatchObject({ ok: true });
  expect(fetch).toHaveBeenCalledWith(`${origin}/api/v1/chat/completions`, expect.objectContaining({
    headers: expect.objectContaining({ "x-9r-cli-token": "test-token" }),
    redirect: "error",
  }));
});
