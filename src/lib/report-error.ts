// The error boundary's report. No user data; the server truncates and logs it as one warn line.
// Network calls go through src/lib/api.ts, which owns the browser fetch and the error envelope.
import type { ClientError } from "../schemas/client-error.js";
import { reportClientError as sendClientError } from "./api.js";

export function reportClientError(report: ClientError): void {
  void sendClientError(report).catch(() => undefined);
}
