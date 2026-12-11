/// <reference types="astro/client" />
// Secrets are set with `wrangler secret put` (deploy) or .dev.vars (local). `wrangler types` writes
// the bindings and vars into worker-configuration.d.ts; the secrets are declared here because they
// never appear in wrangler.jsonc.
interface Env {
  JWT_SECRET?: string;
  GITHUB_OAUTH_CLIENT_ID?: string;
  GITHUB_OAUTH_CLIENT_SECRET?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  MAILYSEND_API_KEY?: string;
  RESEND_API_KEY?: string;
  // The live Mailysend Worker, bound in the deploy envs only.
  MAILYSEND?: Fetcher;
  // Workers AI is bound only when generation is enabled; the chat route falls back to a labelled
  // fixture answer when it is absent, and abstains before it ever calls a model without evidence.
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  AI_MODEL?: string;
  // AgentMail inbound pilot (test environments only). The webhook answers 404 unless all three are set.
  AGENTMAIL_PILOT_INBOX_ID?: string;
  AGENTMAIL_WEBHOOK_SECRET?: string;
  AGENTMAIL_API_KEY?: string;
}

// nodejs_compat gives Workers node:async_hooks; the workers types do not declare the module.
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, fn: () => R): R;
    getStore(): T | undefined;
  }
}
