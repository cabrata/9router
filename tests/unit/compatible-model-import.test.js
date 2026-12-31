import { describe, expect, it, vi } from "vitest";
import { parseOpenAIModelCapabilities } from "../../open-sse/providers/capabilities.js";

const db = vi.hoisted(() => ({
  getCustomModels: vi.fn(async () => []),
  addCustomModel: vi.fn(async () => false),
  deleteCustomModel: vi.fn(),
}));
vi.mock("@/models", () => db);
const { POST } = await import("../../src/app/api/models/custom/route.js");

const levels = ["none", "minimal", "low", "medium", "high", "xhigh"];

describe("compatible model import metadata", () => {
  it("reads Keybit context and keeps the upstream ID intact", () => {
    const model = { id: "kb/auto-keybit", context: 1000000, vision: true };
    expect(parseOpenAIModelCapabilities(model)).toEqual({ contextWindow: 1000000, vision: true });
    expect(model.id).toBe("kb/auto-keybit");
  });

  it("preserves explicit false and completion limits with thinking levels", () => {
    const caps = parseOpenAIModelCapabilities({
      id: "kb/big-pickle", context_length: 200000, max_completion_tokens: 32000,
      vision: false, isVL: true, thinking_levels: levels,
    });
    expect(caps).toEqual({ contextWindow: 200000, maxOutput: 32000, vision: false, reasoning: true, thinkingLevels: levels });
    expect(parseOpenAIModelCapabilities(caps)).toEqual(caps);
  });

  it("still accepts OpenAI and Anthropic-style aliases", () => {
    expect(parseOpenAIModelCapabilities({ context_window: 3000000, max_output_tokens: 384000,
      modalities: { input: ["text", "image"] }, supports_reasoning: false }))
      .toEqual({ contextWindow: 3000000, maxOutput: 384000, vision: true, reasoning: false });
    expect(parseOpenAIModelCapabilities({ limit: { context: 200000, output: 8192 }, attachment: true }))
      .toEqual({ contextWindow: 200000, maxOutput: 8192, vision: true });
    expect(parseOpenAIModelCapabilities({ id: "no-metadata" })).toBeNull();
  });

  it("drops invalid limits and thinking levels", () => {
    expect(parseOpenAIModelCapabilities({ context: -1, max_completion_tokens: "invalid",
      thinking_levels: [null, {}, "", "HIGH", "high", "high"] }))
      .toEqual({ reasoning: true, thinkingLevels: ["high"] });
  });

  it("passes limits, false and validated levels through custom-model persistence", async () => {
    const caps = { contextWindow: 1000000, maxOutput: 32000, vision: false, reasoning: true,
      thinkingLevels: [...levels, null, {}, "high", "bad level"], secret: "drop" };
    const response = await POST(new Request("http://localhost/api/models/custom", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ providerAlias: "compatible-import-test", id: "kb/big-pickle", caps }),
    }));
    expect(response.status).toBe(200);
    expect(db.addCustomModel).toHaveBeenLastCalledWith({
      providerAlias: "compatible-import-test", id: "kb/big-pickle", type: "llm", name: undefined,
      caps: { contextWindow: 1000000, maxOutput: 32000, vision: false, reasoning: true, thinkingLevels: levels },
    });
  });
});
