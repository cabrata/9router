// FreePI (freepi.ai) — the backend behind the free-pi CLI (`npx -y free-pi-cli`).
// OpenAI-compatible /v1/chat/completions; the credential is a long-lived bearer
// JWT minted by the CLI's GitHub device flow. There is no refresh grant, so an
// expired token means signing in again.
import { proxyAwareFetch } from "../utils/proxyFetch.js";

export const FREEPI_API_BASE = "https://api.freepi.ai";
// Version the CLI reports in x-client-version; keep in step with the shipped CLI.
export const FREEPI_CLI_VERSION = "0.6.30";
// Terms-acceptance version the CLI submits before polling (free-pi-cli consent.ts).
export const FREEPI_CONSENT_VERSION = "4";

// Static client fingerprint sent on every request so the backend sees 9Router the
// same way it sees the official CLI. x-session-id is added per request (freepiHeaders hook).
export const FREEPI_HEADERS = {
  "x-client-version": FREEPI_CLI_VERSION,
  "x-ad-context": "none",
};

// Device/token calls carry the caller's timezone + locale (free-pi-cli deviceReport()).
export function freepiDeviceReport() {
  try {
    const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions();
    return { ...(timeZone ? { timezone: timeZone } : {}), ...(locale ? { locale } : {}) };
  } catch {
    return {};
  }
}

export function freepiRequest(path, body = {}, { token, signal } = {}) {
  return proxyAwareFetch(`${FREEPI_API_BASE}${path}`, {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...FREEPI_HEADERS,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

export function freepiMe(token, signal) {
  return proxyAwareFetch(`${FREEPI_API_BASE}/me`, {
    method: "GET",
    redirect: "error",
    signal,
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
  });
}
