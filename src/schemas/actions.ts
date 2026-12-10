// The Actions page contract shared by the server and the browser (S-17). The list is filtered by
// status and assignee scope and page-cursored; every edit carries the revision the browser last
// saw, so a newer save answers 409 with both versions instead of overwriting it.
import { z } from "zod";

/** The fixed page size of the Actions page, matching the design's list. */
export const ACTIONS_PAGE_SIZE = 25;

export const ACTION_STATUSES = ["open", "done"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const ACTION_OWNER_FILTERS = ["me", "unassigned"] as const;
export type ActionOwnerFilter = (typeof ACTION_OWNER_FILTERS)[number];

/** GET /api/actions?status=&owner=&cursor= */
export const ActionsQuerySchema = z.object({
  status: z.enum(ACTION_STATUSES, { message: "Filter by open or done." }).optional(),
  owner: z.enum(ACTION_OWNER_FILTERS, { message: "Filter by me or unassigned." }).optional(),
  cursor: z.string().max(200, "The page cursor is not valid.").optional(),
});
export type ActionsQuery = z.infer<typeof ActionsQuerySchema>;

const ActionCursorSchema = z.object({ offset: z.number().int().min(0).max(1_000_000) });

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

export function encodeActionsCursor(offset: number): string {
  return toBase64Url(JSON.stringify({ offset }));
}

/** The decoded offset, or null for a cursor this build did not produce. */
export function decodeActionsCursor(value: string): number | null {
  const raw = fromBase64Url(value);
  if (!raw) return null;
  try {
    const parsed = ActionCursorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.offset : null;
  } catch {
    return null;
  }
}

/** One row: the action, its owner, due date, status, meeting and the source offset. */
export const ActionRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  ownerId: z.string().nullable(),
  ownerName: z.string().nullable(),
  dueDate: z.number().int().nullable(),
  status: z.string(),
  meetingId: z.string(),
  meetingTitle: z.string(),
  seconds: z.number().int().min(0).nullable(),
  revision: z.number().int(),
  updatedAt: z.number(),
});
export type ActionRow = z.infer<typeof ActionRowSchema>;

/** GET /api/actions */
export const ActionsResponseSchema = z.object({
  rows: z.array(ActionRowSchema),
  nextCursor: z.string().nullable(),
});
export type ActionsResponse = z.infer<typeof ActionsResponseSchema>;

/** PATCH /api/actions/:id: the revision is required, at least one editable field is required. */
export const ActionPatchSchema = z
  .object({
    title: z.string().trim().min(1, "Give the action a title.").max(200, "Use 200 characters or fewer.").optional(),
    ownerId: z.string().trim().min(1, "Choose an owner or unassign the action.").nullable().optional(),
    dueDate: z.number().int().min(0, "Choose a real due date.").max(10_000_000_000_000, "Choose a real due date.").nullable().optional(),
    status: z.enum(ACTION_STATUSES, { message: "Mark the action open or done." }).optional(),
    revision: z.number().int().min(1, "Send the revision you last saw."),
  })
  .refine(
    (value) => value.title !== undefined || value.ownerId !== undefined || value.dueDate !== undefined || value.status !== undefined,
    { message: "Change at least one field." },
  );
export type ActionPatchInput = z.infer<typeof ActionPatchSchema>;

export const ActionResponseSchema = z.object({ action: ActionRowSchema });
export type ActionResponse = z.infer<typeof ActionResponseSchema>;

/** The URL the Actions page calls. One place, so no route is written twice. */
export function actionsUrl(query: { status?: string; owner?: string; cursor?: string } = {}): string {
  const search = new URLSearchParams();
  if (query.status) search.set("status", query.status);
  if (query.owner) search.set("owner", query.owner);
  if (query.cursor) search.set("cursor", query.cursor);
  const value = search.toString();
  return `/api/actions${value ? `?${value}` : ""}`;
}

export function actionUrl(id: string): string {
  return `/api/actions/${encodeURIComponent(id)}`;
}
