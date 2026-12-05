import { afterEach, expect, test, vi } from "vitest";
import { proxyAwareFetch } from "open-sse/utils/proxyFetch.js";
import { FREEPI_API_BASE, FREEPI_CONSENT_VERSION } from "open-sse/services/freepi.js";
import freepi from "@/lib/oauth/providers/freepi.js";

vi.mock("open-sse/utils/proxyFetch.js", async (importOriginal) => ({
  ...await importOriginal(),
  proxyAwareFetch: vi.fn(),
}));

afterEach(() => vi.resetAllMocks());

test("FreePI device flow records consent and polls using the CLI endpoints", async () => {
  proxyAwareFetch
    .mockResolvedValueOnce(Response.json({
      session_id: "11111111-1111-4111-8111-111111111111",
      user_code: "ABCD-1234",
      verification_uri: "https://github.com/login/device",
      interval: 5,
      expires_in: 900,
      poll_secret: "poll_secret",
    }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ token: "freepi-test-token" }));

  const device = await freepi.requestDeviceCode(freepi.config);
  expect(device).toMatchObject({
    device_code: "11111111-1111-4111-8111-111111111111",
    user_code: "ABCD-1234",
    verification_uri: "https://github.com/login/device",
    interval: 5,
    expires_in: 900,
    _freepiPollSecret: "poll_secret",
  });
  const consentReq = JSON.parse(proxyAwareFetch.mock.calls[1][1].body);
  expect(proxyAwareFetch.mock.calls[0][0]).toBe(`${FREEPI_API_BASE}/auth/github/device`);
  expect(proxyAwareFetch.mock.calls[0][1].redirect).toBe("error");
  expect(consentReq).toEqual({ session_id: device.device_code, consent_version: FREEPI_CONSENT_VERSION });

  const result = await freepi.pollToken(freepi.config, device.device_code, null, { _freepiPollSecret: "poll_secret" });
  expect(result).toEqual({ ok: true, data: { access_token: "freepi-test-token" } });
  expect(proxyAwareFetch.mock.calls[2][0]).toBe(`${FREEPI_API_BASE}/auth/token`);
  expect(JSON.parse(proxyAwareFetch.mock.calls[2][1].body)).toMatchObject({
    session_id: device.device_code,
    poll_secret: "poll_secret",
  });
});

test("FreePI reports pending, denied, and expired device sessions distinctly", async () => {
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
