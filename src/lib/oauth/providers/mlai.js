import { PROVIDER_OAUTH } from "open-sse/config/providers.js";
import { mlaiRequest, mapMlaiToken } from "open-sse/services/mlai.js";

export default {
  config: PROVIDER_OAUTH.mlai,
  flowType: "authorization_code_pkce",
  stateBytes: 24,
  buildAuthUrl(config, redirectUri, state, challenge) {
    const callback = new URL(redirectUri);
    if (callback.protocol !== "http:" || callback.hostname !== "127.0.0.1" ||
        !callback.port || callback.pathname !== "/callback" || callback.href !== `${callback.origin}/callback`) {
      throw new Error("ML.AI requires an HTTP loopback callback with an explicit port");
    }
    const params = new URLSearchParams({ port: callback.port, state, challenge, surface: "laptop", label: "9Router" });
    return `${config.authorizeUrl}?${params}`;
  },
  async exchangeToken(config, code, _redirect, verifier, state) {
    if (typeof code !== "string" || code.length < 50 || code.length > 3500 ||
        typeof verifier !== "string" || !/^[\w-]{43}$/.test(verifier) ||
        typeof state !== "string" || !/^[\w-]{32}$/.test(state)) {
      throw new Error("Invalid ML.AI OAuth callback. Start the login again.");
    }
    const response = await mlaiRequest(config.tokenUrl, { action: "exchange", code, verifier });
    if (!response.ok) throw new Error(`ML.AI OAuth exchange failed (HTTP ${response.status})`);
    const token = await response.json();
    if (token?.surface !== "laptop") throw new Error("Invalid ML.AI OAuth response");
    return token;
  },
  mapTokens: mapMlaiToken,
};
