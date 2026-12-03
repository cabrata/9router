export default {
  id: "mlai",
  alias: "mlai",
  category: "oauth",
  authType: "oauth",
  hasOAuth: true,
  display: {
    name: "ML.AI Code",
    color: "#64748B",
    website: "https://code.ml.ai",
  },
  transport: {
    baseUrl: "https://code.ml.ai/api/laptop",
    format: "openai",
    headers: {
      "X-MLAI-Client": "laptop",
      "X-MLAI-Protocol": "1",
      "X-MLAI-Version": "0.3.47",
    },
  },
  oauth: {
    authorizeUrl: "https://code.ml.ai/clients/auth",
    tokenUrl: "https://code.ml.ai/api/clients",
    refreshUrl: "https://code.ml.ai/api/clients",
    refreshLeadMs: 30 * 86400 * 1000,
  },
  models: [
    { id: "pixis-opus", name: "Opus 5.5R" },
    { id: "pixis", name: "Pixis" },
    { id: "pixis-sol", name: "GPT 6.1R Sol" },
    { id: "ml-ai-forge", name: "ML.ai Forge" },
  ],
};
