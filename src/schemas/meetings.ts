// The meetings library contract shared by the server and the browser. The list query is validated
// with zod at the route boundary, the cursor stays opaque (a base64 sort position), and the row DTO
// is the only shape that leaves the repository.
import { z } from "zod";

/** The fixed page size of the meetings library, named by the design. */
export const MEETINGS_PAGE_SIZE = 25;

/** The monthly operational limit the usage line reports, in seconds (2,000 minutes). */
export const MEETINGS_MONTHLY_LIMIT_SECONDS = 120_000;

/** The meeting states the status filter offers. */
export const MEETING_STATUSES = ["ready", "processing", "partial", "failed"] as const;
export type MeetingStatusFilter = (typeof MEETING_STATUSES)[number];

/** The access filter offers the two meetings a user can hold. */
export const MEETING_ACCESSES = ["private", "workspace"] as const;
export type MeetingAccessFilter = (typeof MEETING_ACCESSES)[number];

/** An opaque page cursor: the offset of the next row in the newest-first order. */
export const MeetingsCursorSchema = z.object({ offset: z.number().int().min(0).max(1_000_000) });
export type MeetingsCursor = z.infer<typeof MeetingsCursorSchema>;

function toBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    return atob(padded);
  } catch {
    return null;
  }
}

export function encodeMeetingsCursor(offset: number): string {
  return toBase64Url(JSON.stringify({ offset }));
}

/** The decoded offset, or null for a cursor this build did not produce. */
export function decodeMeetingsCursor(value: string): number | null {
  const raw = fromBase64Url(value);
  if (!raw) return null;
  try {
    const parsed = MeetingsCursorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.offset : null;
  } catch {
    return null;
  }
}

/** GET /api/meetings?q=&status=&access=&cursor= */
export const MeetingsQuerySchema = z.object({
  q: z.string().trim().max(120, "Search with 120 characters or fewer.").optional(),
  status: z.enum(MEETING_STATUSES, { message: "Filter by ready, processing, partial or failed." }).optional(),
  access: z.enum(MEETING_ACCESSES, { message: "Filter by private or workspace." }).optional(),
  cursor: z.string().max(200, "The page cursor is not valid.").optional(),
});
export type MeetingsQuery = z.infer<typeof MeetingsQuerySchema>;

/** One row of the meetings library. */
export const MeetingRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  occurredAt: z.number(),
  durationSeconds: z.number().nullable(),
  access: z.string().nullable(),
  status: z.string(),
});
export type MeetingRow = z.infer<typeof MeetingRowSchema>;

export const MeetingsResponseSchema = z.object({
  rows: z.array(MeetingRowSchema),
  nextCursor: z.string().nullable(),
  count: z.number(),
});
export type MeetingsResponse = z.infer<typeof MeetingsResponseSchema>;

/** GET /api/meetings/:id, the detail shell ticket 019 extends. */
export const MeetingDetailResponseSchema = z.object({
  meeting: MeetingRowSchema,
  status: z.string(),
  minutes: z
    .object({ version: z.number(), body: z.string(), createdAt: z.number() })
    .nullable(),
});
export type MeetingDetailResponse = z.infer<typeof MeetingDetailResponseSchema>;
