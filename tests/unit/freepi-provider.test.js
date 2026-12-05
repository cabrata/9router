import { afterEach, expect, test, vi } from "vitest";
import { proxyAwareFetch } from "open-sse/utils/proxyFetch.js";
import { FREEPI_API_BASE, FREEPI_CONSENT_VERSION } from "open-sse/services/freepi.js";
import freepi from "@/lib/oauth/providers/freepi.js";

vi.mock("open-sse/utils/proxyFetch.js", async (importOriginal) => ({
  ...await importOriginal(),
  proxyAwareFetch: vi.fn(),
}));

afterEach(() => vi.resetAllMocks());

const CONNECT_URL = "https://freepi.ai/connect#t=link-token";

test("FreePI connect flow uses the browser link (GitHub, Google, or email)", async () => {
  proxyAwareFetch
    .mockResolvedValueOnce(Response.json({
      session_id: "11111111-1111-4111-8111-111111111111",
      poll_secret: "poll_secret",
      confirm_code: "ABCD-1234",
      connect_url: CONNECT_URL,
      interval: 2,
      expires_in: 1800,
    }))
    .mockResolvedValueOnce(Response.json({ token: "freepi-test-token" }));

  const device = await freepi.requestDeviceCode(freepi.config);
  expect(device).toMatchObject({
    device_code: "11111111-1111-4111-8111-111111111111",
    user_code: "ABCD-1234",
    verification_uri: CONNECT_URL,
    interval: 2,
    expires_in: 1800,
    _freepiPollSecret: "poll_secret",
  });
  expect(proxyAwareFetch.mock.calls[0][0]).toBe(`${FREEPI_API_BASE}/auth/connect/start`);
  expect(proxyAwareFetch.mock.calls[0][1].redirect).toBe("error");
  expect(JSON.parse(proxyAwareFetch.mock.calls[0][1].body)).toEqual({ consent_version: FREEPI_CONSENT_VERSION });

  const result = await freepi.pollToken(freepi.config, device.device_code, null, { _freepiPollSecret: "poll_secret" });
  expect(result).toEqual({ ok: true, data: { access_token: "freepi-test-token" } });
  expect(proxyAwareFetch.mock.calls[1][0]).toBe(`${FREEPI_API_BASE}/auth/connect/poll`);
  expect(JSON.parse(proxyAwareFetch.mock.calls[1][1].body)).toMatchObject({
    session_id: device.device_code,
    poll_secret: "poll_secret",
  });
});

test("FreePI reports pending, denied, and expired connect sessions distinctly", async () => {
  proxyAwareFetch.mockResolvedValueOnce(Response.json({ status: "pending" }));
  expect(await freepi.pollToken(freepi.config, "session", null, {})).toMatchObject({ data: { error: "authorization_pending" } });

  proxyAwareFetch.mockResolvedValueOnce(Response.json({ code: "denied", message: "no" }, { status: 403 }));
  expect(await freepi.pollToken(freepi.config, "session", null, {})).toMatchObject({ data: { error: "access_denied" } });

  proxyAwareFetch.mockResolvedValueOnce(Response.json({ code: "expired", message: "expired" }, { status: 410 }));
  expect(await freepi.pollToken(freepi.config, "session", null, {})).toMatchObject({ data: { error: "expired_token" } });
});

test("FreePI maps the CLI JWT and account identity without creating refresh credentials", async () => {
  proxyAwareFetch.mockResolvedValueOnce(Response.json({ user_id: "user-1", handle: "tester" }));
  const result = await freepi.postExchange({ access_token: "jwt" });
  const mapped = freepi.mapTokens({ access_token: "jwt" }, result);
  expect(mapped).toMatchObject({
    accessToken: "jwt",
    refreshToken: null,
    name: "tester",
    displayName: "tester",
    providerSpecificData: { handle: "tester", userId: "user-1", sessionId: expect.any(String) },
  });
});
