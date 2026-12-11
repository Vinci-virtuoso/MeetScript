import { handle } from "@astrojs/cloudflare/handler";
import { scheduled } from "./server/cron.js";
import { handleInboundEmail } from "./server/inbound-email.js";

export default { fetch: handle, scheduled, email: handleInboundEmail };
