// Cited retrieval and answer generation for S-16. Retrieval reads only the caller's transcript
// segments, then reauthorizes every candidate against D1 (the meeting is the caller's and the
// segment belongs to the latest transcript version) before any model sees it. No evidence means an
// explicit abstention: the model is never asked to guess. Workers AI is used only when the binding
// exists; otherwise the same evidence becomes a labelled local fixture answer.
import {
  countMeetings,
  findLatestTranscript,
  findMeeting,
  findTranscriptSegment,
  searchTranscriptSegments,
  type Conversation,
  type Meeting,
  type TranscriptSegment,
} from "../db/index.js";
import type { ChatCandidate, ChatSource } from "../schemas/chat.js";

const STOP_WORDS = new Set([
  "a",
  "about",
  "after",
  "again",
  "all",
  "also",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "for",
  "from",
  "get",
  "had",
  "has",
  "have",
  "having",
  "he",
  "her",
  "here",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "me",
  "more",
  "most",
  "my",
  "no",
  "not",
  "of",
  "on",
  "or",
  "our",
  "out",
  "over",
  "she",
  "should",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "too",
  "up",
  "us",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

/** A light stem so "decide", "decided" and "deciding" share one search term. */
function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** The searchable terms of a question, deduplicated and stemmed. */
export function questionTerms(question: string): string[] {
  const words = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
    .map(stem)
    .filter((word) => word.length >= 3);
  return [...new Set(words)].slice(0, 12);
}

/** mm:ss or h:mm:ss, the receipt stub's time. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function toSource(meeting: Meeting, segment: TranscriptSegment): ChatSource {
  return {
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    segmentId: segment.id,
    seconds: Math.floor(segment.startsMs / 1000),
    quote: segment.text,
    speaker: segment.speaker || null,
    date: meeting.startsAt ?? meeting.updatedAt,
  };
}

export interface Evidence {
  sources: ChatSource[];
  candidates: ChatCandidate[];
  searchedMeetings: number;
  foundMeetings: number;
  terms: string[];
}

/**
 * The passages that answer the question, plus the meetings that mention it without answering it.
 * Every candidate is re-read through owner-scoped repository calls; a missing or stale row is
 * dropped, never used.
 */
export async function retrieveEvidence(
  db: D1Database,
  ownerId: string,
  conversation: Conversation,
  question: string,
): Promise<Evidence> {
  const terms = questionTerms(question);
  const searchedMeetings = await countMeetings(db, ownerId);
  if (terms.length === 0) return { sources: [], candidates: [], searchedMeetings, foundMeetings: 0, terms };

  const rows = await searchTranscriptSegments(db, ownerId, terms, 60);
  const latest = new Map<string, number>();
  const meetings = new Map<string, Meeting | null>();
  const scored: Array<{ meeting: Meeting; segment: TranscriptSegment; score: number }> = [];
  const mentioned = new Map<string, ChatCandidate>();

  for (const row of rows) {
    if (!latest.has(row.meetingId)) {
      const transcript = await findLatestTranscript(db, ownerId, row.meetingId);
      latest.set(row.meetingId, transcript?.version ?? -1);
    }
    if (row.version !== latest.get(row.meetingId)) continue;

    if (!meetings.has(row.meetingId)) {
      meetings.set(row.meetingId, await findMeeting(db, ownerId, row.meetingId));
    }
    const meeting = meetings.get(row.meetingId);
    if (!meeting) continue;
    if (conversation.scope === "workspace" && meeting.workspaceId !== conversation.workspaceId) continue;

    const segment = await findTranscriptSegment(db, ownerId, row.id);
    if (!segment || segment.version !== row.version) continue;

    const text = segment.text.toLowerCase();
    const score = terms.filter((term) => text.includes(term)).length;
    mentioned.set(meeting.id, { meetingId: meeting.id, meetingTitle: meeting.title });
    scored.push({ meeting, segment, score });
  }

  const minScore = terms.length === 1 ? 1 : 2;
  const qualifying = scored.filter((entry) => entry.score >= minScore).sort((a, b) => b.score - a.score || b.segment.startsMs - a.segment.startsMs);

  const sources: ChatSource[] = [];
  const perMeeting = new Map<string, number>();
  for (const entry of qualifying) {
    const used = perMeeting.get(entry.meeting.id) ?? 0;
    if (used >= 2) continue;
    perMeeting.set(entry.meeting.id, used + 1);
    sources.push(toSource(entry.meeting, entry.segment));
    if (sources.length >= 4) break;
  }

  const foundMeetings = new Set(qualifying.map((entry) => entry.meeting.id)).size;
  const candidates = sources.length === 0 ? [...mentioned.values()].slice(0, 4) : [];
  return { sources, candidates, searchedMeetings, foundMeetings, terms };
}

/** The explicit abstention: no answer, a reason, and never a guess. */
export function abstentionText(terms: string[], candidates: ChatCandidate[]): string {
  if (candidates.length > 0) {
    const names = candidates.map((candidate) => candidate.meetingTitle).join(" and ");
    const verb = candidates.length === 1 ? "mentions" : "mention";
    return `No meeting you can open answers this. ${names} ${verb} ${terms.join(", ")}, but none answers the question, so there is no answer to give.`;
  }
  return "No meeting you can open answers this. Nothing in your meetings answers that question, so there is no answer to give.";
}

/** The guarded model prompt: the passages are the only allowed evidence. */
function prompt(question: string, sources: ChatSource[]): string {
  const passages = sources
    .map((source, index) => `[${index + 1}] ${source.meetingTitle} at ${clock(source.seconds)}: "${source.quote}"`)
    .join("\n");
  return [
    "Answer the question using only the transcript passages below.",
    "Cite each claim with its passage number in square brackets.",
    "If the passages do not answer the question, say plainly that there is no answer.",
    "",
    `Question: ${question}`,
    "",
    passages,
  ].join("\n");
}

function modelText(result: unknown): string | null {
  if (typeof result === "string") return result.trim() || null;
  if (result && typeof result === "object" && "response" in result && typeof (result as { response?: unknown }).response === "string") {
    return (result as { response: string }).response.trim() || null;
  }
  return null;
}

/** The deterministic local answer when Workers AI is not bound. It quotes the evidence verbatim. */
export function fixtureAnswer(sources: ChatSource[]): string {
  return sources
    .map((source, index) => `${index === 0 ? "From" : "In"} ${source.meetingTitle}: "${source.quote}" (${clock(source.seconds)}).`)
    .join(" ");
}

/** Ask Workers AI when it is bound; any failure falls back to the labelled fixture answer. */
export async function generateAnswer(ai: Env["AI"], model: string | undefined, question: string, sources: ChatSource[]): Promise<string> {
  if (ai) {
    try {
      const result = await ai.run(model ?? "@cf/meta/llama-3.1-8b-instruct", {
        messages: [
          { role: "system", content: "You answer only from the supplied meeting transcript passages. Never guess." },
          { role: "user", content: prompt(question, sources) },
        ],
        max_tokens: 320,
      });
      const text = modelText(result);
      if (text) return text;
    } catch {
      // A missing model or an exhausted quota is not an answer: use the evidence verbatim.
    }
  }
  return fixtureAnswer(sources);
}

/** Split an answer into sentence-sized deltas, keeping every character so the stream joins exactly. */
export function answerChunks(answer: string): string[] {
  const matches = answer.match(/[^.!?]+[.!?]+["']?\s*/g) ?? [];
  if (matches.join("") === answer) return matches;
  return [answer];
}
