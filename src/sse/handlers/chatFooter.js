export async function withChatFooter(response, footer) {
  if (!response.ok || !response.body) return response;
  const type = response.headers.get("content-type") || "";
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  const suffix = `\n\n${footer}`;
  const text = new Set();
  const blocked = new Set();

  function append(data) {
    if (!Array.isArray(data?.choices)) return false;
    let changed = false;
    for (const choice of data.choices) {
      const index = choice?.index ?? 0;
      const part = choice?.message ?? choice?.delta;
      if (part?.tool_calls?.length || part?.function_call || part?.refusal) blocked.add(index);
      if (typeof part?.content === "string" && part.content) text.add(index);
      if (choice?.finish_reason !== "stop" || !text.has(index) || blocked.has(index)) continue;
      if (part?.content != null && typeof part.content !== "string") continue;
      const target = part ?? (choice.delta = {});
      target.content = (target.content ?? "") + suffix;
      blocked.add(index);
      changed = true;
    }
    return changed;
  }

  if (type.includes("application/json")) {
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { /* Preserve malformed upstream responses. */ }
    return new Response(append(data) ? JSON.stringify(data) : raw, { status: response.status, headers });
  }
  if (!type.includes("text/event-stream")) return response;

  function rewrite(line) {
    if (!line.startsWith("data:")) return line;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") return line;
    let data;
    try { data = JSON.parse(payload); } catch { return line; }
    return append(data) ? `data: ${JSON.stringify(data)}` : line;
  }

  let pending = "";
  const stream = response.body.pipeThrough(new TextDecoderStream())
    .pipeThrough(new TransformStream({
      transform(chunk, controller) {
        const lines = (pending + chunk).split("\n");
        pending = lines.pop();
        for (const line of lines) controller.enqueue(rewrite(line) + "\n");
      },
      flush(controller) {
        if (pending) controller.enqueue(rewrite(pending));
      },
    }))
    .pipeThrough(new TextEncoderStream());
  return new Response(stream, { status: response.status, headers });
}
