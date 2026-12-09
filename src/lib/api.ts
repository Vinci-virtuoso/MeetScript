// Typed calls to /api/*. Every request goes through this module (or src/lib/auth-client.ts once the
// auth ticket lands) and every response is parsed with the shared zod schema at the boundary.
import { ClientErrorSchema, type ClientError } from "../schemas/client-error.js";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

/** Read an error envelope `{ error, message, ...fields }` into an ApiClientError. */
export async function errorFrom(response: Response): Promise<ApiClientError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    // no JSON body
  }
  const { error, message, ...fields } = body;
  return new ApiClientError(
    response.status,
    typeof error === "string" ? error : "http_error",
    typeof message === "string" ? message : `Request failed (${response.status}).`,
    fields,
  );
}

/** fetch with same-origin credentials; throws ApiClientError on a non-2xx response. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  headers.set("X-Client-Platform", "web");
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (!response.ok) throw await errorFrom(response);
  return response;
}

/** POST the error boundary report. The message is truncated by the server schema. */
export async function reportClientError(report: ClientError): Promise<void> {
  const body = ClientErrorSchema.parse({ ...report, url: report.url ?? (typeof location === "undefined" ? undefined : location.pathname) });
  await apiFetch("/api/client-errors", { method: "POST", body: JSON.stringify(body) });
}

export async function getOpenApi(): Promise<Record<string, unknown>> {
  return (await (await apiFetch("/api/openapi.json")).json()) as Record<string, unknown>;
}
