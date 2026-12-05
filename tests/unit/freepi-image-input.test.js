import { describe, expect, it } from "vitest";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";
import { FreepiExecutor } from "../../open-sse/executors/freepi.js";
import { handleComboChat } from "../../open-sse/services/combo.js";

// FreePI serves text-only: it answers 403 image_input_not_allowed for image and
// PDF parts on every account and has no VL model in /client-version. The model
// ids it exposes are vision-capable elsewhere (DeepSeek V4.1-Flash, GLM 5.3), so
// the provider must clamp the modality instead of the shared model table.
describe("freePI input capabilities", () => {
  it("keeps text/routing caps but drops every non-text input modality", () => {
    const caps = getCapabilitiesForModel("freepi", "deepseek-v4.1-flash");
    expect(caps).toMatchObject({
      vision: false,
      pdf: false,
      videoInput: false,
      reasoning: true,
      thinkingFormat: "deepseek",
      contextWindow: 1000000,
      maxOutput: 384000,
    });
  });

  it("clamps a model whose global entry advertises pdf and video input", () => {
    const caps = getCapabilitiesForModel("freepi", "glm-5.3-flash");
    expect(caps.vision).toBe(false);
    expect(caps.pdf).toBe(false);
    expect(caps.videoInput).toBe(false);
  });

  it("does not clamp the same model id on providers that accept images", () => {
    expect(getCapabilitiesForModel("cbai", "deepseek-v4.1-flash").vision).toBe(true);
    expect(getCapabilitiesForModel(undefined, "deepseek-v4.1-flash").vision).toBe(true);
  });
});

describe("FreePI parseError", () => {
  it("maps the image gate to a request-scoped 400 with a usable message", () => {
    const executor = new FreepiExecutor();
    const bodyText = JSON.stringify({
      code: "image_input_not_allowed",
      message: "image input is not available for this account",
      error: { code: "image_input_not_allowed", type: "free_pi_error" },
    });

    const parsed = executor.parseError({ status: 403 }, bodyText);
    expect(parsed.status).toBe(400);
    expect(parsed.message).toContain("FreePI does not allow image");
    // No cooldown hint: the credential is healthy, only this request was refused.
    expect(parsed.resetsAtMs).toBeUndefined();
  });

  it("leaves unrelated errors untouched", () => {
    const executor = new FreepiExecutor();
    const bodyText = JSON.stringify({ code: "unauthorized", message: "missing bearer token" });

    const parsed = executor.parseError({ status: 401 }, bodyText);
    expect(parsed.status).toBe(401);
    expect(parsed.message).toBe(bodyText);
  });
});

describe("FreePI image-gate combo fallback", () => {
  it("returns FreePI's clear error without a combo, but advances to vision-capable member in a combo", async () => {
    const calls = [];
    const handleSingleModel = async (_body, model) => {
      calls.push(model);
      return model === "freepi/deepseek-v4.1-flash"
        ? new Response(JSON.stringify({ error: { message: "FreePI does not allow image input" } }), {
            status: 400,
            headers: { "content-type": "application/json" },
          })
        : new Response(JSON.stringify({ choices: [{ message: { content: "7482, green rectangle" } }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
    };

    const result = await handleComboChat({
      body: {
        messages: [{ role: "user", content: [
          { type: "text", text: "Read this image" },
          { type: "image_url", image_url: { url: "data:image/png;base64,AA==" } },
        ] }],
      },
      models: ["freepi/deepseek-v4.1-flash", "cbai/deepseek-v4.1-flash"],
      handleSingleModel,
      log: { info() {}, warn() {}, error() {}, debug() {} },
      comboStrategy: "fallback",
      autoSwitch: false,
    });

    expect(result.status).toBe(200);
    expect(calls).toEqual(["freepi/deepseek-v4.1-flash", "cbai/deepseek-v4.1-flash"]);
    expect((await result.json()).choices[0].message.content).toContain("7482");
  });
});
