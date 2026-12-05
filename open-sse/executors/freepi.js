import { DefaultExecutor } from "./default.js";
import { HTTP_STATUS } from "../config/runtimeConfig.js";

/**
 * FreePI serves text models fine but refuses image / PDF / video parts on every
 * account: 403 {"code":"image_input_not_allowed"}.
 *
 * Left as a 403 that would (a) read to the caller as "insufficient quota" and
 * (b) cool the credential down for two minutes, so every later text request on
 * the same connection appeared broken. Re-map it to a 400: request-scoped, no
 * account cooldown, and combo fallback moves straight to a provider that accepts
 * images.
 */
export class FreepiExecutor extends DefaultExecutor {
  constructor() {
    super("freepi");
  }

  parseError(response, bodyText) {
    if (bodyText) {
      try {
        const data = JSON.parse(bodyText);
        const code = data?.code || data?.error?.code;
        if (code === "image_input_not_allowed") {
          return {
            status: HTTP_STATUS.BAD_REQUEST,
            message:
              "FreePI does not allow image, PDF, or video input for this account. "
              + "Send a text-only request or use a provider that accepts images.",
          };
        }
      } catch {}
    }
    return super.parseError(response, bodyText);
  }
}

export default FreepiExecutor;