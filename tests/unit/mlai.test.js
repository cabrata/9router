import { afterEach, expect, test, vi } from "vitest";
import { MlaiExecutor } from "open-sse/executors/mlai.js";
import { refreshProviderCredentials, shouldRefreshCredentials } from "open-sse/services/oauthCredentialManager.js";
import { proxyAwareFetch } from "open-sse/utils/proxyFetch.js";
import mlai from "@/lib/oauth/providers/mlai.js";
import { generatePKCE } from "@/lib/oauth/utils/pkce.js";

vi.mock("open-sse/utils/proxyFetch.js", async (importOriginal) => ({
  ...await importOriginal(),
  proxyAwareFetch: vi.fn(),
}));

const gateway = "https://code.ml.ai/api/model/test";
const device = { token: "mlaid_test", expires: Date.now() + 86400000, surface: "laptop" };
const input = {
  model: "pixis-opus",
  body: { messages: [{ role: "user", content: "Hi" }] },
  credentials: { accessToken: device.token },
};

afterEach(() => vi.resetAllMocks());

const request = (index) => {
  const [url, options] = proxyAwareFetch.mock.calls[index];
  return { url, ...options, body: JSON.parse(options.body) };
};

test("ML.AI browser OAuth uses loopback and exchanges PKCE code without a secret", async () => {
  const redirect = "http://127.0.0.1:20127/callback";
  const { codeVerifier, codeChallenge, state } = generatePKCE(undefined, mlai.stateBytes);
  const url = new URL(mlai.buildAuthUrl(mlai.config, redirect, state, codeChallenge));
  expect(url.origin + url.pathname).toBe("https://code.ml.ai/clients/auth");
  expect(Object.fromEntries(url.searchParams)).toEqual({ port: "20127", state, challenge: codeChallenge, surface: "laptop", label: "9Router" });
  expect(state).toHaveLength(32);
  expect(() => mlai.buildAuthUrl(mlai.config, "https://remote.example/callback", state, codeChallenge)).toThrow("loopback");
  const code = "a".repeat(50);
  await expect(mlai.exchangeToken(mlai.config, code, redirect, codeVerifier, "bad")).rejects.toThrow("Invalid ML.AI OAuth callback");
  expect(proxyAwareFetch).not.toHaveBeenCalled();
  proxyAwareFetch.mockResolvedValueOnce(Response.json(device));
  const tokens = mlai.mapTokens(await mlai.exchangeToken(mlai.config, code, redirect, codeVerifier, state));
  expect(tokens).toMatchObject({ accessToken: device.token, expiresIn: expect.any(Number) });
  expect(tokens.refreshToken).toBeUndefined();
  expect(request(0)).toMatchObject({ url: "https://code.ml.ai/api/clients", redirect: "error", body: { action: "exchange", code, verifier: codeVerifier } });
});

test("renewal authenticates with the device token, not a refresh token", async () => {
  proxyAwareFetch.mockResolvedValueOnce(Response.json({ ...device, renewed: true, token: "mlaid_rotated" }));
  const credentials = { ...input.credentials, expiresAt: new Date(device.expires).toISOString() };
  expect(shouldRefreshCredentials("mlai", credentials)).toBe(true);
  expect(await refreshProviderCredentials("mlai", credentials)).toMatchObject({ accessToken: "mlaid_rotated" });
  expect(request(0)).toMatchObject({ body: { action: "renew" }, headers: { Authorization: `Bearer ${device.token}` } });
});

test.each([false, true])("chat forwards the upstream body and closes its run (stream=%s)", async (stream) => {
  const payload = stream ? "data: [DONE]\n\n" : '{"choices":[]}';
  proxyAwareFetch.mockResolvedValueOnce(Response.json({ gateway, token: "run_test" }))
    .mockResolvedValueOnce(new Response(payload)).mockResolvedValueOnce(Response.json({ ok: true }));
  const result = await new MlaiExecutor().execute({ ...input, stream });
  expect(await result.response.text()).toBe(payload);
  expect(request(0)).toMatchObject({ body: { action: "start", model: input.model }, headers: { Authorization: `Bearer ${device.token}` } });
  expect(request(1)).toMatchObject({ url: `${gateway}/chat/completions`, body: { ...input.body, model: "main", stream }, headers: { Authorization: "Bearer run_test" }, redirect: "error" });
  expect(request(2)).toMatchObject({ body: { action: "finish", state: "completed" }, headers: { Authorization: "Bearer run_test" } });
  expect(result.headers).toEqual({});
});

test("gateway origin is pinned, and a cancelled stream stops its run", async () => {
  proxyAwareFetch.mockResolvedValueOnce(Response.json({ gateway: "https://untrusted.example", token: "run_test" }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  await expect(new MlaiExecutor().execute(input)).rejects.toThrow("ML.AI gateway request failed");
  expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
  expect(request(1).body).toEqual({ action: "finish", state: "error" });

  proxyAwareFetch.mockResolvedValueOnce(Response.json({ gateway, token: "run_test" }))
    .mockResolvedValueOnce(new Response(new ReadableStream())).mockResolvedValueOnce(Response.json({ ok: true }));
  const result = await new MlaiExecutor().execute({ ...input, stream: true });
  await result.response.body.cancel();
  expect(request(4).body).toEqual({ action: "finish", state: "stopped" });
});
