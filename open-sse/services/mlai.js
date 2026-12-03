import { PROVIDERS, PROVIDER_OAUTH } from "../config/providers.js";
import { proxyAwareFetch } from "../utils/proxyFetch.js";

export function mlaiRequest(url, body, { token, signal, proxyOptions } = {}) {
  const timeout = AbortSignal.timeout(45000);
  return proxyAwareFetch(url, {
    method: "POST",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      ...PROVIDERS.mlai.headers,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  }, proxyOptions);
}

export function mapMlaiToken(data) {
  const expiresIn = Math.ceil((data?.expires - Date.now()) / 1000);
  if (typeof data?.token !== "string" || !/^mlaid_[\w.-]+$/.test(data.token) ||
      !Number.isFinite(data.expires) || expiresIn <= 0 || !Number.isFinite(new Date(data.expires).getTime())) {
    throw new Error("Invalid ML.AI device token response");
  }
  return { accessToken: data.token, expiresIn };
}

export async function renewMlaiToken(credentials, log) {
  if (!credentials?.accessToken) return null;
  try {
    const response = await mlaiRequest(PROVIDER_OAUTH.mlai.refreshUrl, { action: "renew" }, { token: credentials.accessToken });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.renewed ? mapMlaiToken(data) : null;
  } catch {
    log?.warn?.("TOKEN_REFRESH", "ML.AI device token renewal failed");
    return null;
  }
}
