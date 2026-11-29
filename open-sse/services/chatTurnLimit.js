import { OPENAI_BLOCK, RESPONSES_ITEM, ROLE } from "../translator/schema/index.js";
import { CHAT_TURN_LIMIT_KEEP_RECENT } from "../config/runtimeConfig.js";

export function isChatTurnLimit(value) {
  return value === null || (Number.isSafeInteger(value) && value >= 2);
}

const isInstruction = ({ role }) => role === ROLE.SYSTEM || role === ROLE.DEVELOPER;
const isCall = ({ type }) => type === RESPONSES_ITEM.FUNCTION_CALL || type === RESPONSES_ITEM.CUSTOM_TOOL_CALL;
const isModelItem = (item) => item.role === ROLE.ASSISTANT || isCall(item) || item.type === RESPONSES_ITEM.REASONING;
const outputId = (item) => item.tool_call_id ?? (
  item.type === RESPONSES_ITEM.FUNCTION_CALL_OUTPUT || item.type === RESPONSES_ITEM.CUSTOM_TOOL_CALL_OUTPUT
    ? item.call_id : undefined
);
const isText = ({ content }) => !Array.isArray(content) || content.every((part) =>
  [OPENAI_BLOCK.TEXT, RESPONSES_ITEM.INPUT_TEXT, RESPONSES_ITEM.OUTPUT_TEXT].includes(part?.type));

export function mergeChatHistory(body, apiType, limit, force = false) {
  if (body?.previous_response_id || body?.conversation) return null;
  const responses = apiType === "responses";
  const key = responses ? "input" : "messages";
  const history = body?.[key];
  if (!Array.isArray(history) || history.some((item) => !item || typeof item !== "object" || item.type === "item_reference")) return null;

  const turns = [];
  let latestUser = -1;
  let modelRunStart = -1;
  let countedModelRun = false;
  for (const [index, item] of history.entries()) {
    if (item.role === ROLE.USER) latestUser = index;
    if (!responses && item.role === ROLE.ASSISTANT) {
      turns.push(index);
    } else if (responses && isModelItem(item)) {
      if (modelRunStart === -1) modelRunStart = index;
      if (!countedModelRun && item.type !== RESPONSES_ITEM.REASONING) {
        turns.push(modelRunStart);
        countedModelRun = true;
      }
    } else {
      modelRunStart = -1;
      countedModelRun = false;
    }
  }
  if (!force && turns.length < limit) return null;

  // Keep the current user exchange intact when possible. Long agent loops may
  // need to cut at a model turn instead, keeping its calls and outputs together.
  const keep = force ? 1 : Math.min(limit - 1, CHAT_TURN_LIMIT_KEEP_RECENT);
  const cut = turns.filter((index) => index >= latestUser).length > keep ? turns.at(-keep) : latestUser;
  if (cut <= 0) return null;

  const prefix = history.slice(0, cut);
  const suffix = history.slice(cut);
  const archive = prefix.filter((item) => !isInstruction(item));
  // ponytail: no rewriting attachments into text. Add format-aware attachment
  // packing if old multimodal turns must also be merged.
  if (archive.length < 2 || !archive.every(isText)) return null;
  const archivedCalls = new Set(archive.flatMap((item) => [
    ...(isCall(item) ? [item.call_id] : []),
    ...(Array.isArray(item.tool_calls) ? item.tool_calls.map((call) => call?.id) : []),
  ]));
  if (suffix.some((item) => outputId(item) != null && archivedCalls.has(outputId(item)))) return null;

  const content = `Earlier conversation in chronological order (JSON). Continue the latest user request using this history and the messages that follow. Do not repeat completed tool calls.\n${JSON.stringify(archive)}`;
  const merged = responses ? { type: RESPONSES_ITEM.MESSAGE, role: ROLE.USER, content } : { role: ROLE.USER, content };
  return { ...body, [key]: [...prefix.filter(isInstruction), merged, ...suffix] };
}
