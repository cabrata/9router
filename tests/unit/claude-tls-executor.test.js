import { afterEach, describe, expect, it, vi } from "vitest";
import { BaseExecutor } from "../../open-sse/executors/base.js";
import { DefaultExecutor } from "../../open-sse/executors/default.js";
import { claudeTlsFetch, isClaudeTlsReady } from "../../open-sse/services/claudeTlsClient.js";

vi.mock("../../open-sse/services/claudeTlsClient.js", () => ({
  claudeTlsFetch: vi.fn(),
  isClaudeTlsReady: vi.fn(),
  isClaudeTlsCertError: vi.fn(() => false),
  disableClaudeTls: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());

describe("Claude TLS executor integration", () => {
  it.each([
    ["claude", true, true],
    ["claude", false, false],
    ["openai-compatible-test", true, false],
    ["anthropic-compatible-test", true, false],
  ])("selects the first-party wire only when ready (%s, %s)", async (provider, ready, selected) => {
    isClaudeTlsReady.mockReturnValue(ready);
    const execute = vi.spyOn(BaseExecutor.prototype, "execute").mockResolvedValue({ response: Response.json({}) });
    const args = { model: "test", body: { messages: [] }, stream: false, credentials: { apiKey: "test" } };
    await new DefaultExecutor(provider).execute(args);
    const sent = execute.mock.calls[0][0];
    expect(sent.directFetch?.proxyCapable === true).toBe(selected);
    if (selected) {
      const response = Response.json({ content: [] });
      claudeTlsFetch.mockResolvedValueOnce(response);
      const options = { method: "POST", body: "{}" };
      expect(await sent.directFetch("https://api.anthropic.com/v1/messages", options, "http://proxy.test:8080")).toBe(response);
      expect(claudeTlsFetch).toHaveBeenCalledWith("https://api.anthropic.com/v1/messages", options, "http://proxy.test:8080");
    }
  });

  it("keeps a caller-supplied transport", async () => {
    const execute = vi.spyOn(BaseExecutor.prototype, "execute").mockResolvedValue({ response: Response.json({}) });
    const directFetch = vi.fn();
    await new DefaultExecutor("claude").execute({ model: "test", credentials: { apiKey: "test" }, directFetch });
    expect(execute.mock.calls[0][0].directFetch).toBe(directFetch);
  });

  it("keeps native transport for a non-Anthropic endpoint", async () => {
    const execute = vi.spyOn(BaseExecutor.prototype, "execute").mockResolvedValue({ response: Response.json({}) });
    await new DefaultExecutor("claude").execute({
      model: "test",
      credentials: { apiKey: "test", runtimeTransport: { baseUrl: "https://relay.test/v1/messages" } },
    });
    expect(execute.mock.calls[0][0].directFetch).toBeUndefined();
  });
});
