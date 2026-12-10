import { expect, test } from "vitest";
import REGISTRY from "../../open-sse/providers/registry/index.js";
import freepi from "../../open-sse/providers/registry/freepi.js";
import mlai from "../../open-sse/providers/registry/mlai.js";
import perchai from "../../open-sse/providers/registry/perchai.js";
import desearch from "../../open-sse/providers/registry/desearch.js";
import { PROVIDERS, PROVIDER_MODELS, PROVIDER_OAUTH, PROVIDER_MEDIA } from "../../open-sse/providers/index.js";
import { getExecutor } from "../../open-sse/executors/index.js";
import { ClaudeExecutor } from "../../open-sse/executors/claude.js";
import { MistralExecutor } from "../../open-sse/executors/mistral.js";
import { FreepiExecutor } from "../../open-sse/executors/freepi.js";
import { MlaiExecutor } from "../../open-sse/executors/mlai.js";
import { PerchAiExecutor } from "../../open-sse/executors/perchai.js";

test.each([freepi, mlai, perchai])("preserves $id registry, transport, models and OAuth", (entry) => {
  expect(REGISTRY.filter(({ id }) => id === entry.id)).toEqual([entry]);
  expect(PROVIDERS[entry.id]).toMatchObject(entry.transport);
  expect(PROVIDER_MODELS[entry.alias].map(({ id }) => id)).toEqual(entry.models.map(({ id }) => id));
  expect(PROVIDER_OAUTH[entry.id]).toMatchObject(entry.oauth);
});

test("appends Desearch without duplicating providers or changing fork order", () => {
  const ids = REGISTRY.map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(REGISTRY.filter((entry) => [perchai, mlai, freepi].includes(entry))).toEqual([perchai, mlai, freepi]);
  expect(REGISTRY.slice(-3)).toEqual([mlai, freepi, desearch]);
  expect(PROVIDER_MEDIA.desearch).toMatchObject({
    serviceKinds: ["webSearch"],
    searchConfig: desearch.searchConfig,
  });
});

test.each([
  ["claude", ClaudeExecutor],
  ["mistral", MistralExecutor],
  ["freepi", FreepiExecutor],
  ["mlai", MlaiExecutor],
  ["perchai", PerchAiExecutor],
  ["perch", PerchAiExecutor],
])("dispatches %s to its specialized executor", (provider, Executor) => {
  expect(getExecutor(provider)).toBeInstanceOf(Executor);
});
