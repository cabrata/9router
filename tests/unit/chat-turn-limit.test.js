import { describe, expect, it, vi } from "vitest";
import { DefaultExecutor } from "../../open-sse/executors/default.js";
import { mergeChatHistory } from "../../open-sse/services/chatTurnLimit.js";

const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });
const system = { role: "system", content: "Project rules" };
const messages = [system, user("Original goal"), assistant("Decision"), user("Next step"), assistant("Progress"), user("Continue")];
const archive = (message) => JSON.parse(message.content.slice(message.content.indexOf("\n") + 1));

describe("OpenAI-compatible chat turn limit", () => {
  it("merges old Chat Completions history without losing text or changing the client request", () => {
    const original = { messages, stream: true, tools: [] };
    expect(mergeChatHistory(original, "chat", 3)).toBeNull();
    const merged = mergeChatHistory(original, "chat", 2);
    expect(merged.messages).toEqual([system, expect.objectContaining({ role: "user" }), messages.at(-1)]);
    expect(archive(merged.messages[1])).toEqual(messages.slice(1, -1));
    expect(merged.stream).toBe(true);
    expect(merged.tools).toBe(original.tools);
    expect(original.messages).toHaveLength(6);
  });

  it.each(["chat", "responses"])("keeps active %s calls and outputs native", (apiType) => {
    const responses = apiType === "responses";
    const firstCall = responses
      ? { type: "function_call", call_id: "old", name: "read", arguments: "{}" }
      : { ...assistant(null), tool_calls: [{ id: "old", type: "function", function: { name: "read", arguments: "{}" } }] };
    const firstOutput = responses
      ? { type: "function_call_output", call_id: "old", output: "Done" }
      : { role: "tool", tool_call_id: "old", content: "Done" };
    const pending = [firstCall, firstOutput].map((item) => JSON.parse(JSON.stringify(item).replace('"old"', '"new"')));
    const key = responses ? "input" : "messages";
    const history = [user("Goal"), firstCall, firstOutput, ...pending];
    const merged = mergeChatHistory({ [key]: history }, apiType, 2);
    expect(archive(merged[key][0])).toEqual(history.slice(0, 3));
    expect(merged[key].slice(1)).toEqual(pending);
  });

  it("does not rewrite stateful references, old attachments, or split pairs", () => {
    expect(mergeChatHistory({ input: messages, previous_response_id: "resp_1" }, "responses", 2)).toBeNull();
    expect(mergeChatHistory({ input: [{ type: "item_reference", id: "msg_1" }, ...messages] }, "responses", 2)).toBeNull();
    expect(mergeChatHistory({ messages: [user([{ type: "image_url" }]), ...messages] }, "chat", 2)).toBeNull();
    const call = { ...assistant(null), tool_calls: [{ id: "call" }] };
    const output = { role: "tool", tool_call_id: "call", content: "Done" };
    expect(mergeChatHistory({ messages: [user("Goal"), call, user("Continue"), output] }, "chat", 2, true)).toBeNull();
  });

  it("compacts a long agent loop before sending to a turn-limited upstream", async () => {
    const executor = new DefaultExecutor("openai-compatible-chat-test");
    const history = [user("Original goal"), ...Array.from({ length: 85 }, (_, i) => assistant(`Step ${i}`))];
    const directFetch = vi.fn(async (_url, options) => {
      const { messages: sent } = JSON.parse(options.body);
      expect(archive(sent[0])).toEqual(history.slice(0, -4));
      expect(sent.slice(1)).toEqual(history.slice(-4));
      return Response.json({ choices: [] });
    });
    const { response } = await executor.execute({
      model: "test", body: { messages: history }, stream: false, directFetch,
      credentials: { apiKey: "test", providerSpecificData: { chatTurnLimit: 85 } },
    });
    expect(response.ok).toBe(true);
    expect(directFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [null, "session_turn_limit_exceeded", 1],
    [100, "different_error", 1],
    [100, "session_turn_limit_exceeded", 2],
  ])("retries at most once for an enabled limit (%s, %s)", async (chatTurnLimit, code, calls) => {
    const executor = new DefaultExecutor("openai-compatible-chat-test");
    const directFetch = vi.fn(async () => Response.json({ error: { code } }, { status: 400 }));
    const { response } = await executor.execute({
      model: "test", body: { messages }, stream: false, directFetch,
      credentials: { apiKey: "test", providerSpecificData: { baseUrl: "https://example.test/v1", chatTurnLimit } },
    });
    expect(directFetch).toHaveBeenCalledTimes(calls);
    expect(JSON.parse(directFetch.mock.calls[0][1].body).messages).toEqual(messages);
    if (calls === 2) {
      const sent = JSON.parse(directFetch.mock.calls[1][1].body).messages;
      expect(archive(sent[1])).toEqual(messages.slice(1, -1));
      expect(sent.at(-1)).toEqual(messages.at(-1));
    }
    expect(await response.json()).toEqual({ error: { code } });
  });

  it("returns the successful upstream reply after a limit error", async () => {
    const executor = new DefaultExecutor("openai-compatible-chat-test");
    const directFetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { code: "session_turn_limit_exceeded" } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: assistant("Continuing") }] }));
    const { response } = await executor.execute({
      model: "test", body: { messages }, stream: false, directFetch,
      credentials: { apiKey: "test", providerSpecificData: { chatTurnLimit: 100 } },
    });
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({ choices: [{ message: assistant("Continuing") }] });
    expect(directFetch).toHaveBeenCalledTimes(2);
  });
});
