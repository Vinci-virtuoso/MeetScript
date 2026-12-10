// S-14 assembly: turns the owner-scoped repository rows into the meeting detail, transcript and recap
// DTOs. Only observed values are reported: a stage, an elapsed time, a source segment or a delivery
// state appears when a row supports it. No SQL and no I/O here.
import type {
  ActionItem,
  CaptureSession,
  Meeting,
  Minutes,
  RecapDelivery,
  RecordingChunk,
  Transcript,
  TranscriptSegment,
  Workspace,
} from "../db/index.js";
import { personName } from "./dto.js";
import type {
  CaptureStage,
  MeetingAction,
  MeetingAudio,
  MeetingCapture,
  MeetingPartial,
  MinutesBody,
  MinutesSection,
  RecapDeliveryDto,
  TranscriptSegmentDto,
} from "../schemas/meeting-detail.js";
import { MinutesBodySchema } from "../schemas/meeting-detail.js";

const DAY = 86_400_000;
const DEFAULT_AUDIO_DAYS = 30;

/** A minutes body kept as JSON; a plain body still shows as the summary with no claims. */
export function parseMinutesBody(raw: string): MinutesBody {
  try {
    const parsed = MinutesBodySchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // not JSON: the summary below keeps the content readable
  }
  return { summary: raw, sections: [] };
}

/** The segment containing an offset, else the nearest one that starts before it. */
export function segmentAt(segments: TranscriptSegment[], seconds: number): TranscriptSegment | null {
  const ms = seconds * 1000;
  const containing = segments.find((segment) => segment.startsMs <= ms && segment.endsMs >= ms);
  if (containing) return containing;
  const before = segments.filter((segment) => segment.startsMs <= ms);
  return before.length > 0 ? before[before.length - 1]! : null;
}

/** The minutes with every source resolved to its exact transcript segment. */
export function resolveMinutesBody(body: MinutesBody, segments: TranscriptSegment[]): MinutesBody {
  const sections: MinutesSection[] = body.sections.map((section) => ({
    kind: section.kind,
    claims: section.claims.map((claim) => ({
      ...claim,
      sources: claim.sources.map((source) => ({
        seconds: source.seconds,
        segmentId: segmentAt(segments, source.seconds)?.id ?? null,
      })),
    })),
  }));
  return { ...body, sections };
}

/** The source offset the minutes gave an action, matched by its title. The Actions page reuses it. */
export function actionSeconds(action: ActionItem, body: MinutesBody): number | null {
  const title = action.title.trim().toLowerCase();
  for (const section of body.sections) {
    for (const claim of section.claims) {
      if (!claim.text.trim().toLowerCase().startsWith(title.slice(0, 40))) continue;
      const source = claim.sources[0];
      if (source) return source.seconds;
    }
  }
  return null;
}

export function toMeetingAction(action: ActionItem, body: MinutesBody): MeetingAction {
  return {
    id: action.id,
    title: action.title,
    ownerName: action.assigneeId ? personName(action.assigneeId) : null,
    dueDate: action.dueDate,
    status: action.status,
    seconds: actionSeconds(action, body),
  };
}

function partsLabel(count: number): string {
  return count === 1 ? "1 part" : `${count} parts`;
}

function hhmm(value: number): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }).format(new Date(value));
}

function capturedSeconds(chunks: RecordingChunk[]): number {
  return Math.round(chunks.reduce((total, chunk) => total + chunk.durationMs, 0) / 1000);
}

/** The stages the status strip draws, from the rows the server actually has. */
export function buildCapture(
  meeting: Meeting,
  session: CaptureSession | null,
  chunks: RecordingChunk[],
  hasTranscript: boolean,
  hasMinutes: boolean,
  recipientCount: number,
): MeetingCapture | null {
  const state = meeting.status;
  if (!["waiting", "joining", "recording", "stopping", "processing", "partial"].includes(state)) return null;

  const elapsed =
    state === "recording" || state === "stopping"
      ? Math.max(0, Math.round((Date.now() - (session?.startedAt ?? meeting.startsAt ?? meeting.createdAt)) / 1000))
      : null;

  let stages: CaptureStage[] = [];
  if (state === "waiting" || state === "joining") {
    stages = [
      { label: "Scheduled", state: "done" },
      { label: "Joining", state: "done" },
      { label: 'Waiting for the host to admit "MeetScript - recording"', state: "running" },
      { label: "Recording", state: "pending" },
      { label: "Processing", state: "pending" },
    ];
  } else if (state === "recording" || state === "stopping") {
    stages = [
      { label: `${capturedSeconds(chunks)} seconds saved in ${partsLabel(chunks.length)}, no gaps`, state: "done" },
      { label: "Processing", state: "pending" },
    ];
  } else if (state === "processing") {
    stages = [
      {
        label: session?.endedAt ? `Recording stopped at ${hhmm(session.endedAt)}` : "Recording stopped",
        state: "done",
      },
      { label: `Audio saved in ${partsLabel(chunks.length)}`, state: "done" },
      { label: "Writing the transcript", state: hasTranscript ? "done" : "running" },
      { label: "Writing cited minutes", state: hasMinutes ? "done" : "pending" },
      {
        label: `Sending the recap to ${recipientCount} approved recipient${recipientCount === 1 ? "" : "s"}`,
        state: "pending",
      },
    ];
  } else {
    stages = [
      { label: `Captured ${Math.round(capturedSeconds(chunks) / 60)} minutes in ${partsLabel(chunks.length)}`, state: "done" },
    ];
  }

  return { state, elapsedSeconds: elapsed, lastUpdateAt: session?.heartbeatAt ?? null, stages };
}

/** Audio state and retention. A guest receives no player, so the owner check is explicit. */
export function toMeetingAudio(
  meeting: Meeting,
  workspace: Workspace | null,
  chunks: RecordingChunk[],
  ownerId: string,
  now: number = Date.now(),
): MeetingAudio {
  if (chunks.length === 0) return { state: "none", expiresAt: null, authorized: meeting.ownerId === ownerId };
  const days = workspace?.privacyAudioDays ?? DEFAULT_AUDIO_DAYS;
  const expiresAt = (meeting.startsAt ?? meeting.endsAt ?? meeting.createdAt) + days * DAY;
  return {
    state: expiresAt <= now ? "expired" : "ready",
    expiresAt,
    authorized: meeting.ownerId === ownerId,
  };
}

export function toPartial(meeting: Meeting, chunks: RecordingChunk[]): MeetingPartial | null {
  if (meeting.status !== "partial") return null;
  return { capturedSeconds: capturedSeconds(chunks), gap: null };
}

export function toTranscriptSegments(segments: TranscriptSegment[]): TranscriptSegmentDto[] {
  return segments.map((segment) => ({
    id: segment.id,
    sequence: segment.sequence,
    startsMs: segment.startsMs,
    endsMs: segment.endsMs,
    speaker: segment.speaker,
    text: segment.text,
  }));
}

export function toTranscriptDto(transcript: Transcript) {
  return {
    version: transcript.version,
    language: transcript.language,
    model: transcript.model,
    createdAt: transcript.createdAt,
  };
}

export function toRecapDelivery(delivery: RecapDelivery): RecapDeliveryDto {
  return {
    id: delivery.id,
    recipientEmail: delivery.recipientEmail,
    recipientName: personName(delivery.recipientEmail),
    status: delivery.status,
    attempts: delivery.attempts,
    lastError: delivery.lastError,
    providerKey: delivery.providerKey,
    updatedAt: delivery.updatedAt,
  };
}

/** The latest minutes with its resolved body, or null when the meeting has none. */
export function toMeetingMinutes(minutes: Minutes, segments: TranscriptSegment[]) {
  return {
    version: minutes.version,
    transcriptVersion: minutes.transcriptVersion,
    body: resolveMinutesBody(parseMinutesBody(minutes.body), segments),
    createdAt: minutes.createdAt,
  };
}
