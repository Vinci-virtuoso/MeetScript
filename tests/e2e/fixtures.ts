// The e2e test fixture every spec imports instead of @playwright/test:
//   import { expect, test } from "./fixtures";
// Every browser request to /api/ that no route of the test handles fails the test with the method
// and path, so a screen test never reaches the real server by accident (an unmocked call answers
// 401 or 500 and the page drifts into a state the test did not mean). The guard is a context route
// registered before the test runs, so the test's own page.route and context.route handlers win.
// A test or describe that needs real round trips (sign-in through the dev mail transport, a full
// flow against wrangler dev) opts out with test.use({ realApi: true }).
import { test as base, expect } from "@playwright/test";

type Options = { realApi: boolean };

export const test = base.extend<Options>({
  realApi: [false, { option: true }],
  context: async ({ context, realApi }, use) => {
    const unmocked: string[] = [];
    if (!realApi) {
      await context.route("**/api/**", async (route) => {
        const req = route.request();
        unmocked.push(`${req.method()} ${new URL(req.url()).pathname}`);
        await route.abort("blockedbyclient");
      });
    }
    await use(context);
    if (unmocked.length > 0) {
      const list = [...new Set(unmocked)].join(", ");
      throw new Error(
        `unmocked API request(s): ${list}. Mock each with page.route in the test, ` +
          `or opt out with test.use({ realApi: true }) for a real round trip.`,
      );
    }
  },
});

export { expect };
