// The meeting detail contract shared by the server and the browser (S-14). The minutes are stored as
// JSON with a source for every factual claim; the source is an offset in the transcript plus the
// exact segment the server resolved. A transcript version and the segment a receipt stub opens are
// explicit, so nothing is guessed. Audio is a state and an expiry, never a raw storage URL.
import { z } from "zod";
import { MeetingRowSchema } from "./meetings.js";

/** One receipt stub target: the transcript offset in seconds and the segment it belongs to. */
export const MeetingSourceSchema = z.object({
  seconds: z.number().int().min(0),
  segmentId: z.string().nullable().optional(),
});
export type MeetingSource = z.infer<typeof MeetingSourceSchema>;

export const MinutesClaimSchema = z.object({
  text: z.string(),
  owner: z.string().nullable().optional(),
  due: z.string().nullable().optional(),
  sources: z.array(MeetingSourceSchema),
});
export type MinutesClaim = z.infer<typeof MinutesClaimSchema>;

export const MinutesSectionSchema = z.object({
  kind: z.string(),
  claims: z.array(MinutesClaimSchema),
});
export type MinutesSection = z.infer<typeof MinutesSectionSchema>;

/** The cited minutes body: a short summary and the sections the mockup draws. */
export const MinutesBodySchema = z.object({
  summary: z.string(),
  draft: z.boolean().optional(),
  sections: z.array(MinutesSectionSchema),
});
export type MinutesBody = z.infer<typeof MinutesBodySchema>;

export const MeetingMinutesSchema = z.object({
  version: z.number().int(),
  transcriptVersion: z.number().int(),
  body: MinutesBodySchema,
  createdAt: z.number(),
});
export type MeetingMinutes = z.infer<typeof MeetingMinutesSchema>;

export const MeetingActionSchema = z.object({
  id: z.string(),
  title: z.string(),
  ownerName: z.string().nullable(),
  dueDate: z.number().nullable(),
  status: z.string(),
  /** The source the minutes gave this action, when the transcript supports one. */
  seconds: z.number().int().min(0).nullable(),
});
export type MeetingAction = z.infer<typeof MeetingActionSchema>;

export const AUDIO_STATES = ["ready", "expired", "none"] as const;
export type AudioState = (typeof AUDIO_STATES)[number];

export const MeetingAudioSchema = z.object({
  state: z.enum(AUDIO_STATES),
  /** When retention removes the audio; null when nothing was captured. */
  expiresAt: z.number().nullable(),
  /** True only for the owner who may play it; a guest never receives a player. */
  authorized: z.boolean(),
});
export type MeetingAudio = z.infer<typeof MeetingAudioSchema>;

export const CAPTURE_STAGE_STATES = ["done", "running", "pending"] as const;

export const CaptureStageSchema = z.object({
  label: z.string(),
  state: z.enum(CAPTURE_STAGE_STATES),
});
export type CaptureStage = z.infer<typeof CaptureStageSchema>;

export const MeetingCaptureSchema = z.object({
  state: z.string(),
  /** Observed elapsed seconds while recording; null when the server has none. */
  elapsedSeconds: z.number().int().min(0).nullable(),
  lastUpdateAt: z.number().nullable(),
  stages: z.array(CaptureStageSchema),
});
export type MeetingCapture = z.infer<typeof MeetingCaptureSchema>;

export const MeetingPartialSchema = z.object({
  capturedSeconds: z.number().int().min(0),
  gap: z.object({ startSeconds: z.number().int().min(0), endSeconds: z.number().int().min(0) }).nullable(),
});
export type MeetingPartial = z.infer<typeof MeetingPartialSchema>;

/** GET /api/meetings/:id */
export const MeetingDetailResponseSchema = z.object({
  meeting: MeetingRowSchema,
  status: z.string(),
  minutes: MeetingMinutesSchema.nullable(),
  actions: z.array(MeetingActionSchema),
  audio: MeetingAudioSchema,
  capture: MeetingCaptureSchema.nullable(),
  partial: MeetingPartialSchema.nullable(),
});
export type MeetingDetailResponse = z.infer<typeof MeetingDetailResponseSchema>;

/** GET /api/meetings/:id/transcript?version=&segment= */
export const TranscriptQuerySchema = z.object({
  version: z.coerce.number().int().positive().max(10_000).optional(),
  segment: z.coerce.number().int().min(0).max(86_400).optional(),
});
export type TranscriptQuery = z.infer<typeof TranscriptQuerySchema>;

export const TranscriptSegmentSchema = z.object({
  id: z.string(),
  sequence: z.number().int(),
  startsMs: z.number().int().min(0),
  endsMs: z.number().int().min(0),
  speaker: z.string(),
  text: z.string(),
});
export type TranscriptSegmentDto = z.infer<typeof TranscriptSegmentSchema>;

export const TranscriptResponseSchema = z.object({
  transcript: z.object({
    version: z.number().int(),
    language: z.string(),
    model: z.string(),
    createdAt: z.number(),
  }),
  segments: z.array(TranscriptSegmentSchema),
  /** The exact segment a receipt stub opened, resolved by the server. */
  highlight: z.object({ segmentId: z.string(), startsMs: z.number().int() }).nullable(),
});
export type TranscriptResponse = z.infer<typeof TranscriptResponseSchema>;

export const RECAP_DELIVERY_STATES = ["queued", "accepted", "delivered", "failed", "suppressed"] as const;
export type RecapDeliveryState = (typeof RECAP_DELIVERY_STATES)[number];

export const RecapDeliverySchema = z.object({
  id: z.string(),
  recipientEmail: z.string(),
  recipientName: z.string().nullable(),
  status: z.string(),
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  providerKey: z.string().nullable(),
  updatedAt: z.number(),
});
export type RecapDeliveryDto = z.infer<typeof RecapDeliverySchema>;

/** GET/POST /api/meetings/:id/recaps */
export const RecapsResponseSchema = z.object({
  recap: z.object({ version: z.number().int(), recipientListVersion: z.number().int().nullable() }).nullable(),
  deliveries: z.array(RecapDeliverySchema),
});
export type RecapsResponse = z.infer<typeof RecapsResponseSchema>;

export const RecapResendSchema = z.object({ resend: z.literal(true) });

/** POST /api/meetings/:id/stop */
export const StopRequestSchema = z.object({});
export const StopResponseSchema = z.object({ meeting: MeetingRowSchema, status: z.string() });

/** GET /api/guest/meetings/:id: the verified recipient's read-only view (backend ticket 025). */
export const GuestMeetingResponseSchema = z.object({
  meeting: MeetingRowSchema,
  minutes: MeetingMinutesSchema.nullable(),
  transcript: TranscriptResponseSchema.nullable(),
  viewerEmail: z.string(),
  sharedBy: z.string().nullable(),
  canReadTranscript: z.boolean(),
});
export type GuestMeetingResponse = z.infer<typeof GuestMeetingResponseSchema>;

/** The URLs the meeting detail island calls or links to. One place, so no route is written twice. */
export function meetingDetailUrl(id: string): string {
  return `/api/meetings/${encodeURIComponent(id)}`;
}

export function meetingTranscriptUrl(id: string, query: { version?: number; segment?: number } = {}): string {
  const search = new URLSearchParams();
  if (query.version !== undefined) search.set("version", String(query.version));
  if (query.segment !== undefined) search.set("segment", String(query.segment));
  const value = search.toString();
  return `/api/meetings/${encodeURIComponent(id)}/transcript${value ? `?${value}` : ""}`;
}

export function meetingRecapsUrl(id: string): string {
  return `/api/meetings/${encodeURIComponent(id)}/recaps`;
}

export function meetingStopUrl(id: string): string {
  return `/api/meetings/${encodeURIComponent(id)}/stop`;
}

export function meetingAudioUrl(id: string, from = 0): string {
  return `/api/meetings/${encodeURIComponent(id)}/audio?from=${Math.max(0, Math.floor(from))}`;
}

/** The guest read: the grant token from a source link, when the page has one. */
export function guestMeetingUrl(id: string, grant?: string | null): string {
  const path = `/api/guest/meetings/${encodeURIComponent(id)}`;
  return grant ? `${path}?grant=${encodeURIComponent(grant)}` : path;
}
