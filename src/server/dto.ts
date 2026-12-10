// Small presenters shared by the /api routes. They turn repository rows into the DTOs the zod
// schemas describe, and they never read a row: no SQL and no I/O here.
import type { Meeting } from "../db/index.js";
import type { MeetingRow } from "../schemas/meetings.js";

/** The states whose audio was captured, so the row can show a duration. */
const RECORDED = new Set(["ready", "partial", "processing"]);

export function meetingDurationSeconds(meeting: Meeting): number | null {
  if (!RECORDED.has(meeting.status)) return null;
  return meeting.durationMinutes > 0 ? meeting.durationMinutes * 60 : null;
}

/** One row of the meetings library or the home's recent minutes. */
export function toMeetingRow(meeting: Meeting): MeetingRow {
  return {
    id: meeting.id,
    title: meeting.title,
    occurredAt: meeting.startsAt ?? meeting.createdAt,
    durationSeconds: meetingDurationSeconds(meeting),
    access: meeting.access ?? null,
    status: meeting.status,
  };
}

/** "maya.okafor@example.com" -> "Maya Okafor", the name a row shows without a profile field. */
export function personName(address: string | null | undefined): string | null {
  if (!address) return null;
  const local = address.split("@")[0] ?? address;
  const parts = local.split(/[._+-]/).filter((part) => part.length > 0);
  if (parts.length === 0) return null;
  return parts
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}
