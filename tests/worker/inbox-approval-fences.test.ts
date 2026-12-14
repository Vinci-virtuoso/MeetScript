import { env } from 'cloudflare:test';
import { signAccessToken } from 'loginbase';
import { expect, it } from 'vitest';
import { createAgent, createWorkspace, findInvitationApproval, findOrCreateUser, ingestInvitation, listMeetingOccurrences, tombstoneWorkspace } from '../../src/db/index.js';
import worker from '../../src/server/app.js';

async function fixture() {
  const db = env.DB;
  const { user } = await findOrCreateUser(db, `${crypto.randomUUID()}@example.org`);
  const ownerId = user.id;
  const ws = await createWorkspace(db, { ownerId, name: 'Calendar', consentVersion: '1', disclosureVersion: '1', privacyAudioDays: 30, privacyContentDays: 90 });
  const agent = await createAgent(db, { ownerId, userId: ownerId, address: user.email, displayName: 'Agent', status: 'ready', revision: 1, defaultWorkspaceId: ws.id });
  const token = await signAccessToken(env.JWT_SECRET!, ownerId, `session-${ownerId}`);
  const origin = 'http://127.0.0.1:8787';
  function beforeWrite(callback?: () => Promise<unknown>) {
    if (!callback) return db;
    return { prepare: db.prepare.bind(db), batch: async (statements: D1PreparedStatement[]) => {
      await callback();
      return db.batch(statements);
    } } as D1Database;
  }
  const deliver = async (sequence: number, year = 2099, beforeBatch?: () => Promise<unknown>) => (await ingestInvitation(beforeWrite(beforeBatch), { ownerId, agentId: agent.id, provenance: { kind: 'trusted', organizerEmail: 'host@example.org' }, raw: [
    'From: host@example.org', 'Subject: Calendar', 'Content-Type: text/calendar', '', 'BEGIN:VCALENDAR', 'METHOD:REQUEST', 'BEGIN:VEVENT', 'UID:review', `SEQUENCE:${sequence}`, `SUMMARY:Version ${sequence}`, `DTSTART:${year}1212T140000Z`, `DTEND:${year}1212T150000Z`, 'ORGANIZER:mailto:host@example.org', 'LOCATION:https://meet.google.com/abc-defg-hij', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n') })).invitation;
  return { deliver, occurrences: () => listMeetingOccurrences(db, ownerId), approval: (id: string) => findInvitationApproval(db, ownerId, id), remove: () => tombstoneWorkspace(db, ownerId, ws.id, Date.now()),
    approve: (id: string, revision: number, beforeBatch?: () => Promise<unknown>) => {
      const binding = beforeWrite(beforeBatch);
      return worker.fetch(new Request(`${origin}/api/inbox/${id}/approve`, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: ws.id, recipientListRevision: revision }) }), { ...env, DB: binding } as never);
    },
    untouched: async (id: string) => {
      expect(await findInvitationApproval(db, ownerId, id)).toBeNull();
      expect(await listMeetingOccurrences(db, ownerId)).toEqual([]);
    },
  };
}

it.each(['workspace deletion', 'invitation update'])('fences %s at the decision batch', async transition => {
  const f = await fixture();
  const reviewed = await f.deliver(0);
  const response = await f.approve(reviewed.id, reviewed.recipientListRevision, transition === 'workspace deletion' ? f.remove : () => f.deliver(1));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ current: { id: reviewed.id, sequence: transition === 'workspace deletion' ? 0 : 1 } });
  await f.untouched(reviewed.id);
});

it('retires a decision committed after the inbound read but before its update', async () => {
  const f = await fixture();
  const reviewed = await f.deliver(0);
  const current = await f.deliver(1, 2099, async () => {
    expect((await f.approve(reviewed.id, reviewed.recipientListRevision)).status).toBe(200);
  });
  expect(await f.approval(current.id)).toBeNull();
  expect(await f.occurrences()).toMatchObject([{ state: 'cancelled' }]);
  expect((await f.approve(current.id, reviewed.recipientListRevision)).status).toBe(409);
  expect((await f.approve(current.id, current.recipientListRevision)).status).toBe(200);
});

it('refuses an expired invitation and an unreviewed list revision', async () => {
  const f = await fixture();
  const expired = await f.deliver(0, 2000);
  expect((await f.approve(expired.id, 1)).status).toBe(409);
  const next = await f.deliver(1);
  expect((await f.approve(next.id, next.recipientListRevision + 1)).status).toBe(409);
  await f.untouched(next.id);
});
