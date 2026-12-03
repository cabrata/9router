import { randomUUID } from "node:crypto";
import { BaseExecutor } from "./base.js";
import { PROVIDERS } from "../config/providers.js";
import { refreshProviderCredentials } from "../services/oauthCredentialManager.js";
import { mlaiRequest } from "../services/mlai.js";
import { proxyAwareFetch } from "../utils/proxyFetch.js";

export class MlaiExecutor extends BaseExecutor {
  constructor() {
    super("mlai", PROVIDERS.mlai);
  }

  refreshCredentials(credentials, log) {
    return refreshProviderCredentials(this.provider, credentials, log);
  }

  async execute({ model, body, stream, credentials, signal, proxyOptions, log }) {
    const url = this.config.baseUrl;
    const result = (response, transformedBody = body) => ({ response, url, headers: {}, transformedBody });
    const project = credentials.connectionId || randomUUID();
    const start = await mlaiRequest(url, {
      action: "start", names: 2, project, folder: "9router", folderProject: project, title: "9Router chat", model,
    }, { token: credentials.accessToken, signal, proxyOptions });
    if (!start.ok) {
      await start.body?.cancel();
      return result(Response.json({ error: { message: `ML.AI could not start a run (HTTP ${start.status})` } }, { status: start.status }));
    }

    const run = await start.json();
    if (typeof run?.token !== "string" || !/^[\w.-]+$/.test(run.token)) {
      throw new Error("ML.AI did not return a run token");
    }
    let finished = false;
    const finish = async (state) => {
      if (finished) return;
      finished = true;
      try {
        const response = await mlaiRequest(url, { action: "finish", state }, {
          token: run.token, signal: AbortSignal.timeout(5000), proxyOptions,
        });
        await response.body?.cancel();
        if (response.ok) return;
      } catch { /* Cleanup must not replace the chat result. */ }
      log?.warn?.("MLAI", "Could not finish upstream run");
    };

    try {
      const gateway = new URL(run.gateway);
      if (gateway.origin !== new URL(url).origin || gateway.username || gateway.password || gateway.search || gateway.hash) {
        throw new Error("Unexpected ML.AI gateway URL");
      }
      gateway.pathname = `${gateway.pathname.replace(/\/+$/, "")}/chat/completions`;
      const transformedBody = { ...body, model: "main", stream };
      const response = await proxyAwareFetch(gateway.href, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${run.token}` },
        body: JSON.stringify(transformedBody),
        signal,
      }, proxyOptions);
      if (!response.ok || !response.body) {
        await finish(response.ok ? "completed" : "error");
        return result(response, transformedBody);
      }

      const reader = response.body.getReader();
      let cancelled = false;
      const wrapped = new ReadableStream({
        async pull(controller) {
          try {
            const { done, value } = await reader.read();
            if (cancelled) return;
            if (!done) return controller.enqueue(value);
          } catch (error) {
            if (cancelled) return;
            controller.error(error);
            await finish(signal?.aborted ? "stopped" : "error");
            return;
          }
          await finish("completed");
          if (!cancelled) controller.close();
        },
        async cancel(reason) {
          cancelled = true;
          try { await reader.cancel(reason); }
          finally { await finish("stopped"); }
        },
      });
      return result(new Response(wrapped, { status: response.status, headers: response.headers }), transformedBody);
    } catch {
      await finish(signal?.aborted ? "stopped" : "error");
      if (signal?.aborted) throw signal.reason;
      throw new Error("ML.AI gateway request failed");
    }
  }
}
