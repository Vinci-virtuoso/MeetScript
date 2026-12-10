// The home screen's data contract. Ticket 017 fills GET /api/home from the ledger; the island here
// parses the same shapes, so the mockup states are built once and the route only has to answer them.
import { z } from "zod";

/** The minute line kinds the screen renders. */
export const HomeLineSchema = z.object({
  kind: z.string(),
  text: z.string(),
  /** The source offset in the transcript, in seconds. */
  seconds: z.number(),
});
export type HomeLine = z.infer<typeof HomeLineSchema>;

export const HomeContinueCardSchema = z.object({
  meetingId: z.string(),
  title: z.string(),
  status: z.string(),
  occurredAt: z.number(),
  durationSeconds: z.number().nullable(),
  access: z.string().nullable(),
  lines: z.array(HomeLineSchema),
});
export type HomeContinueCard = z.infer<typeof HomeContinueCardSchema>;

export const HomeMeetingSchema = z.object({
  id: z.string(),
  title: z.string(),
  occurredAt: z.number(),
  durationSeconds: z.number().nullable(),
  access: z.string().nullable(),
  status: z.string(),
});
export type HomeMeeting = z.infer<typeof HomeMeetingSchema>;

export const HomeActionSchema = z.object({
  id: z.string(),
  title: z.string(),
  ownerName: z.string().nullable(),
  dueAt: z.number().nullable(),
  meetingId: z.string(),
  seconds: z.number(),
});
export type HomeAction = z.infer<typeof HomeActionSchema>;

export const HomeOccurrenceSchema = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: z.number(),
  timeZone: z.string().optional(),
});
export type HomeOccurrence = z.infer<typeof HomeOccurrenceSchema>;

export const HomeInvitationSchema = z.object({
  id: z.string(),
  fromName: z.string(),
  summary: z.string(),
  receivedAt: z.number(),
});
export type HomeInvitation = z.infer<typeof HomeInvitationSchema>;

export const HomeUsageSchema = z.object({
  capturedSeconds: z.number(),
  limitSeconds: z.number(),
});
export type HomeUsage = z.infer<typeof HomeUsageSchema>;

export const HomeSchema = z.object({
  /** True on the first visit after onboarding, until the first meeting arrives. */
  firstRun: z.boolean().optional(),
  continueCard: HomeContinueCardSchema.nullable().optional(),
  recentMeetings: z.array(HomeMeetingSchema).optional(),
  openActions: z.array(HomeActionSchema).optional(),
  nextOccurrence: HomeOccurrenceSchema.nullable().optional(),
  pendingInvitations: z.array(HomeInvitationSchema).optional(),
  usage: HomeUsageSchema.nullable().optional(),
});
export type HomeData = z.infer<typeof HomeSchema>;
