export const footerExamples = {
  model_used: "gpt-4o",
  token_used: 158,
  input_tokens: 120,
  output_tokens: 38,
  cached_tokens: 64,
  response_time_ms: 920,
};

export function renderFooter(template, values) {
  return template.replace(/\{([a-z_]+)\}/g, (raw, key) =>
    Object.hasOwn(footerExamples, key) ? values[key] ?? "N/A" : raw
  );
}
