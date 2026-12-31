import { describe, expect, it } from "vitest";
import { withModelCapabilities } from "../../src/lib/modelCatalog/discovery.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import { getThinkingLevels } from "../../open-sse/providers/thinkingLevels.js";

describe("discovery capability precedence", () => {
  it("normalizes upstream metadata before static defaults", () => {
    const [model] = withModelCapabilities("openai", [{
      id: "gpt-6",
      context: 123456,
      max_completion_tokens: 4321,
      vision: false,
      thinkingLevels: ["low", "high"],
    }]);
    expect(model).toMatchObject({
      contextLength: 123456,
      maxOutputTokens: 4321,
      isVL: false,
      isReasoning: true,
      thinking_levels: ["low", "high"],
    });
  });

  it("preserves upstream thinking_levels, including an empty list", () => {
    for (const levels of [["low", "high"], []]) {
      const source = { id: "gpt-6", thinking_levels: levels };
      expect(withModelCapabilities("openai", [source])[0].thinking_levels).toBe(levels);
      expect(source).toEqual({ id: "gpt-6", thinking_levels: levels });
    }
  });

  it("keeps explicit picker fields ahead of parsed aliases", () => {
    const [model] = withModelCapabilities("minimax", [{
      id: "MiniMax-M4",
      contextLength: 654321,
      context: 123456,
      maxOutputTokens: 9876,
      max_completion_tokens: 4321,
      isVL: false,
      vision: true,
      isReasoning: false,
      reasoning: true,
    }]);
    expect(model).toMatchObject({
      contextLength: 654321,
      maxOutputTokens: 9876,
      isVL: false,
      isReasoning: false,
    });
  });

  it("retains static fallbacks and MiniMax-only default output limits", () => {
    const caps = getCapabilitiesForModel("openai", "gpt-6");
    expect(withModelCapabilities("openai", [{ id: "gpt-6" }])[0]).toEqual({
      id: "gpt-6",
      contextLength: caps.contextWindow,
      isVL: caps.vision,
      isReasoning: caps.reasoning,
      thinking_levels: getThinkingLevels("openai", "gpt-6"),
    });
    expect(withModelCapabilities("minimax", [{ id: "MiniMax-M4" }])[0].maxOutputTokens)
      .toBe(getCapabilitiesForModel("minimax", "MiniMax-M4").maxOutput);
  });

  it("leaves missing IDs untouched and rejects non-array catalogs", () => {
    const source = { name: "Unknown" };
    expect(withModelCapabilities("openai", [source, null])).toEqual([source, null]);
    expect(withModelCapabilities("openai", null)).toEqual([]);
  });
});
