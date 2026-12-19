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

it.each([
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
