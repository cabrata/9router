import { expect, it } from "vitest";
import { withChatFooter } from "../../src/sse/handlers/chatFooter.js";

async function stream(parts, reason = "stop") {
  const frames = parts.map(content => ({ delta: { content }, finish_reason: null }));
  if (reason) frames.push({ delta: {}, finish_reason: reason });
  const raw = frames.map(choice => `data: ${JSON.stringify({ choices: [choice] })}\n\n`).join("");
  const response = new Response(raw + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
  const result = await withChatFooter(response, "My API");
  return (await result.text()).split("\n\n").filter(line => line.startsWith("data: {"))
    .map(line => JSON.parse(line.slice(6)).choices[0].delta.content).join("");
}

const session = "by Example :v · model-a · 1.0s · 14484 Token Total On This Session";
const bar = "─".repeat(76);

it.each([
  [`Hi! ${bar} ${session} ${bar}`, "Hi!"],
  [`Hi!\n${bar}\n${session}`, "Hi!"],
  [`Hi!\n\n---\n_${session}_`, "Hi!"],
  [`Hi!\n${bar}\nby an author`, `Hi!\n${bar}\nby an author`],
  [`Hi!\n${bar}\n${session}\nMore`, `Hi!\n${bar}\n${session}\nMore`],
  ["Answer\n\n---\n**Powered by Example**", "Answer"],
  ["Answer\r\n\r\n_Didukung oleh Example_\r\n", "Answer"],
  ["Answer\n\nMy API", "Answer"],
  ["Powered by Example", "Powered by Example"],
  ["Answer\nPowered by Example\nMore text", "Answer\nPowered by Example\nMore text"],
  ["Answer\n```\nPowered by Example\n```", "Answer\n```\nPowered by Example\n```"],
])("replaces only trailing attribution in JSON and SSE: %s", async (content, body) => {
  const response = Response.json({ choices: [{ message: { content }, finish_reason: "stop" }] });
  const result = await withChatFooter(response, "My API");
  const expected = body + "\n\nMy API";
  expect((await result.json()).choices[0].message.content).toBe(expected);
  expect(await stream([...content])).toBe(expected);
  expect(await stream([content])).toBe(expected);
});

it("restores buffered text on incomplete streams and tool calls", async () => {
  const content = "Answer\nPowered by Example";
  for (const reason of [null, "length", "tool_calls"]) expect(await stream([...content], reason)).toBe(content);
});

it("renders actual model, totals, zero cache and literal unknown fields", async () => {
  const response = Response.json({
    model: "actual", usage: { prompt_tokens: 8, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 0 } },
    choices: [{ message: { content: "Hi\n\nPowered by Other" }, finish_reason: "stop" }],
  });
  const template = "{model_used} {token_used} ({input_tokens}+{output_tokens}) {cached_tokens} {custom} {response_time_ms}ms";
  const result = await withChatFooter(response, template, "alias");
  expect((await result.json()).choices[0].message.content).toMatch(/^Hi\n\nactual 11 \(8\+3\) 0 \{custom\} \d+ms$/);
});

it("uses late SSE usage before DONE without changing event order", async () => {
  const frames = [
    { model: "actual", choices: [{ delta: { content: "Hi" } }] },
    { choices: [{ delta: {}, finish_reason: "stop" }], usage: { total_tokens: 10 } },
    { choices: [], usage: { total_tokens: 12 } },
  ];
  const raw = frames.map(f => `data: ${JSON.stringify(f)}\n\n`).join("") + "data: [DONE]\n\n";
  const response = new Response(raw, { headers: { "Content-Type": "text/event-stream" } });
  const result = await withChatFooter(response, "{model_used}: {token_used} tokens", "alias");
  const chunks = (await result.text()).split("\n\n");
  const event = JSON.parse(chunks[1].slice(6));
  expect(event.id).toMatch(/^chatcmpl-footer-\d+$/);
  expect(event.object).toBe("chat.completion.chunk");
  expect(event.choices).toEqual([{ index: 0, delta: { content: "\n\nactual: 12 tokens" }, finish_reason: null }]);
  chunks.splice(1, 1);
  expect(chunks.join("\n\n")).toBe(raw);
});

it("uses requested model and marks unavailable counts", async () => {
  const response = Response.json({ choices: [{ message: { content: "Hi" }, finish_reason: "stop" }] });
  const result = await withChatFooter(response, "{model_used} {token_used}", "requested");
  expect((await result.json()).choices[0].message.content).toBe("Hi\n\nrequested N/A");
});

it.each(["before", "after", "without", "combined"])("filters footer events %s stop", async order => {
  const frame = (id, content, finish_reason = null) => ({
    id, object: "chat.completion.chunk", created: 1797679144,
    choices: [{ index: 0, delta: { content }, finish_reason }],
  });
  const id = "chatcmpl-footer-1797679144049";
  const stop = frame("chatcmpl-original", "", "stop");
  const events = [
    frame("chatcmpl-original", "Hello"),
    ...(order === "after" ? [stop] : []),
    frame(id, ""),
    frame(id, "Arbitrary upstream signature", order === "combined" ? "stop" : null),
    ...(order === "before" ? [stop] : []),
    { choices: [], usage: { total_tokens: 42 } },
  ];
  const raw = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n";
  const response = new Response(raw, { headers: { "Content-Type": "text/event-stream" } });
  const result = await (await withChatFooter(response, "Mine {token_used}")).text();
  expect(result).not.toContain(id);
  expect(result.match(/chatcmpl-footer-/g)).toHaveLength(1);
  expect(result.indexOf("Mine 42")).toBeLessThan(result.indexOf('"finish_reason":"stop"'));
  expect(result).not.toContain("Arbitrary");
  expect(result.match(/Mine 42/g)).toHaveLength(1);
  expect(result.match(/"finish_reason":"stop"/g)).toHaveLength(1);
  expect(result).toContain('"total_tokens":42');
  expect(result.endsWith("data: [DONE]\n\n")).toBe(true);
});

it("keeps the last word ahead of the standalone footer even when it arrives with stop", async () => {
  const data = { id: "chatcmpl-answer", choices: [{ index: 0, delta: { content: "Last word" }, finish_reason: "stop" }] };
  const response = new Response(`data: ${JSON.stringify(data)}\n\ndata: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  const raw = await (await withChatFooter(response, "Mine")).text();
  const [text, footer, stop] = raw.split("\n\n").slice(0, 3).map(line => JSON.parse(line.slice(6)));
  expect(text.id).toBe(data.id);
  expect(text.choices[0].delta.content).toBe("Last word");
  expect(footer.choices[0].delta.content).toBe("\n\nMine");
  expect(stop.choices[0]).toEqual({ index: 0, delta: {}, finish_reason: "stop" });
});
