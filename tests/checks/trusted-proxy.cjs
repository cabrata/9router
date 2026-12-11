const assert = require("node:assert/strict");
const http = require("node:http");

process.env.NINEROUTER_TRUSTED_PROXIES = "127.0.0.2,127.0.0.0/8";
require("../../custom-server.js");

const server = http.createServer((req, res) => res.end(JSON.stringify(req.headers)));
server.listen(0, "127.0.0.1", async () => {
  async function check(localAddress, forwarded, expected, viaProxy) {
    const headers = await new Promise((resolve, reject) => {
      http.get({ host: "127.0.0.1", port: server.address().port, localAddress, headers: {
        "x-real-ip": forwarded, "x-forwarded-for": forwarded,
        "x-9r-real-ip": "198.51.100.1", "x-9r-peer-token": "untrusted",
      } }, async (res) => {
        try {
          let body = "";
          for await (const chunk of res) body += chunk;
          resolve(JSON.parse(body));
        } catch (error) { reject(error); }
      }).on("error", reject);
    });
    assert.equal(headers["x-9r-real-ip"], expected);
    assert.equal(headers["x-9r-via-proxy"], viaProxy);
    assert.equal(headers["x-forwarded-for"], undefined);
    assert.equal(headers["x-9r-peer-token"], process.env.NINEROUTER_PEER_TOKEN);
  }

  try {
    await check("127.0.0.2", "2001:db8::1", "2001:db8::1", "1");
    await check("127.0.0.2", "invalid", "127.0.0.2", "1");
    await check("127.0.0.3", "2001:db8::1", "127.0.0.3", undefined);
  } finally {
    server.close();
  }
});
