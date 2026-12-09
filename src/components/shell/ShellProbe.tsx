import { ErrorBoundary } from "@/components/ErrorBoundary";

/**
 * A QA probe used by tests/e2e/shell.spec.ts to prove the error boundary. It renders nothing on
 * its own. The shell includes it only when the URL has a probe query, and it throws in the browser
 * so the server render still succeeds and the boundary catches one client render.
 */
function ShellProbeBody() {
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("probe") === "throw") {
    throw new Error("ShellProbe failed on purpose");
  }
  return <span data-testid="shell-probe" hidden />;
}

/** The probe island; the boundary sits in the same root so it catches the probe render. */
export function ShellProbe() {
  return (
    <ErrorBoundary component="ShellProbe">
      <ShellProbeBody />
    </ErrorBoundary>
  );
}
