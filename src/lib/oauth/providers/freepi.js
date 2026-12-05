import { randomUUID } from "node:crypto";
import { PROVIDER_OAUTH } from "open-sse/config/providers.js";
import {
  FREEPI_CONSENT_VERSION,
  freepiDeviceReport,
  freepiMe,
  freepiRequest,
} from "open-sse/services/freepi.js";

// FreePI sign-in mirrors the default `npx -y free-pi-cli` flow: mint a connect
// link, show the confirm code, then poll /auth/connect/poll until a bearer JWT is
// issued. The link opens freepi.ai where GitHub, Google, or email all work.
// The JWT is long-lived and has no refresh grant, so an expired token means
// running the login again.
const freepi = {
  config: PROVIDER_OAUTH.freepi,
  // The router framework calls this poll-based flow "device_code"; FreePI's
  // connect flow has the same shape (show link/code → poll → token).
  flowType: "device_code",
  requestDeviceCode: async (config) => {
    const res = await freepiRequest(
      "/auth/connect/start",
      { consent_version: FREEPI_CONSENT_VERSION },
      { signal: AbortSignal.timeout(20000) },
    );
    if (!res.ok) {
      throw new Error(`FreePI connect start failed (HTTP ${res.status})`);
    }
    const data = await res.json();
    if (!data?.session_id || !data?.connect_url) {
      throw new Error("FreePI connect response is missing session_id/connect_url");
    }

    return {
      device_code: data.session_id,
      user_code: data.confirm_code,
      verification_uri: data.connect_url,
      interval: data.interval || 5,
      expires_in: data.expires_in || 1800,
      // Threaded back to pollToken through the modal's extraData.
      _freepiPollSecret: data.poll_secret,
    };
  },
  pollToken: async (config, deviceCode, _codeVerifier, extraData) => {
    const res = await freepiRequest(
      "/auth/connect/poll",
      {
        session_id: deviceCode,
        ...(extraData?._freepiPollSecret ? { poll_secret: extraData._freepiPollSecret } : {}),
        ...freepiDeviceReport(),
      },
      { signal: AbortSignal.timeout(30000) },
    );

    let body = {};
    try {
      body = await res.json();
    } catch {
      // non-JSON refusal — fall through to the status-based handling below
    }

    if (res.ok) {
      if (typeof body?.token === "string" && body.token) {
        return { ok: true, data: { access_token: body.token } };
      }
      if (body?.code === "consent_required") {
        return {
          ok: true,
          data: { error: "access_denied", error_description: "FreePI did not record consent for this sign-in. Start again." },
        };
      }
      // Anything else on 200 (e.g. {"status":"pending"} or a slowdown hint) means keep waiting.
      return { ok: true, data: { error: "authorization_pending" } };
    }

    if (res.status === 403 && body?.code === "denied") {
      return { ok: true, data: { error: "access_denied", error_description: "FreePI sign-in was denied in the browser." } };
    }
    if (res.status === 410 || body?.message === "expired_token") {
      return { ok: true, data: { error: "expired_token" } };
    }
    if (res.status === 429 || res.status >= 500) {
      // Transient upstream trouble — let the client keep polling.
      return { ok: true, data: { error: "authorization_pending" } };
    }
    return {
      ok: true,
      data: { error: "access_denied", error_description: body?.message || `FreePI sign-in failed (HTTP ${res.status})` },
    };
  },
  postExchange: async (tokens) => {
    // /me fills in the handle shown on the connection card. Best-effort.
    try {
      const res = await freepiMe(tokens.access_token, AbortSignal.timeout(15000));
      return res.ok ? await res.json() : {};
    } catch {
      return {};
    }
  },
  mapTokens: (tokens, me) => ({
    accessToken: tokens.access_token,
    refreshToken: null,
    ...(me?.handle ? { name: me.handle, displayName: me.handle } : {}),
    providerSpecificData: {
      // Stable per-connection session id echoed as x-session-id, like the CLI session.
      sessionId: randomUUID(),
      ...(me?.handle ? { handle: me.handle } : {}),
      ...(me?.user_id ? { userId: me.user_id } : {}),
    },
  }),
};

export default freepi;
