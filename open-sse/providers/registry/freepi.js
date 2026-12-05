const freepiProvider = {
  id: "freepi",
  alias: "freepi",
  aliases: [
    "free-pi",
    "freepi-ai",
  ],
  uiAlias: "freepi",
  category: "oauth",
  authType: "oauth",
  hasOAuth: true,
  display: {
    name: "FreePI",
    icon: "savings",
    color: "#0EA5E9",
    textIcon: "FP",
    website: "https://freepi.ai",
    notice: {
      signupUrl: "https://freepi.ai",
    },
  },
  transport: {
    baseUrl: "https://api.freepi.ai/v1/chat/completions",
    format: "openai",
    headers: {
      "x-ad-context": "none",
    },
    auth: {
      combined: true,
      header: "Authorization",
      scheme: "bearer",
      hooks: ["freepiHeaders"],
    },
    validateUrl: "https://api.freepi.ai/me",
  },
  oauth: {
    deviceCodeUrl: "https://api.freepi.ai/auth/github/device",
    tokenUrl: "https://api.freepi.ai/auth/token",
  },
  models: [
    { id: "particle", name: "Particle-1 (FreePI)", contextLength: 420000 },
    { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash (FreePI)", contextLength: 420000 },
    { id: "glm-5.3-flash", name: "GLM 5.3 Flash (FreePI)", contextLength: 420000 },
    { id: "gpt-oss-20b", name: "GPT-OSS 20B (FreePI)", contextLength: 131072 },
    { id: "hy4-flash", name: "Hy4 Flash (FreePI)", contextLength: 420000 },
    { id: "ling-3.0-flash", name: "Ling 3.0 Flash (FreePI)", contextLength: 262144 },
    { id: "ling-3.1-flash", name: "Ling 3.1 Flash (FreePI)", contextLength: 420000 },
    { id: "qwen3.7-flash", name: "Qwen 3.7 Flash (FreePI)", contextLength: 185000 },
    { id: "solar-mini-4", name: "Solar Mini 4 (FreePI)", contextLength: 420000 },
  ],
  modelsFetcher: { url: "https://api.freepi.ai/client-version", type: "freepi" },
  passthroughModels: true,
};

export default freepiProvider;
