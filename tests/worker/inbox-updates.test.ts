import { env } from 'cloudflare:test';
import { signAccessToken } from 'loginbase';
import { expect, it } from 'vitest';
import { createAgent, createWorkspace, findOrCreateUser, ingestInvitation, listInboxInvitations, listMeetingOccurrences } from '../../src/db/index.js';
import worker from '../../src/server/app.js';

async function inbox() {
  const { user } = await findOrCreateUser(env.DB, `${crypto.randomUUID()}@example.org`);
  const ownerId = user.id;
  const workspace = await createWorkspace(env.DB, { ownerId, name: 'Calendar', consentVersion: '1', disclosureVersion: '1', privacyAudioDays: 30, privacyContentDays: 90 });
  const agent = await createAgent(env.DB, { ownerId, userId: ownerId, address: user.email, displayName: 'Agent', status: 'ready', revision: 1, defaultWorkspaceId: workspace.id });
  const origin = 'http://127.0.0.1:8787';
  const token = await signAccessToken(env.JWT_SECRET!, ownerId, `session-${ownerId}`);
  const headers = { Origin: origin, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  return {
    visibleDetails: async () => {
      const response = await worker.fetch(new Request(`${origin}/api/inbox`, { headers }), env as never);
      expect(response.status).toBe(200);
      const { rows } = await response.json<{ rows: { title: string; startsAtUtc: number; sequence: number; state: string; issue: string | null }[] }>();
      return rows.map(({ title, startsAtUtc, sequence, state, issue }) => ({ title, start: new Date(startsAtUtc).toISOString(), sequence, state, issue }));
    },
    deliver: async (sequence: number, hour = '14', method = 'REQUEST', address = 'host@example.org') => {
      const raw = [`From: ${address}`, 'Subject: Calendar update', 'Content-Type: text/calendar', '', 'BEGIN:VCALENDAR', `METHOD:${method}`, 'BEGIN:VEVENT', 'UID:shared', `SEQUENCE:${sequence}`, `SUMMARY:Review at ${hour}`, `DTSTART:20261212T${hour}0000Z`, `DTEND:20261212T${hour}4500Z`, `ORGANIZER:mailto:${address}`, 'LOCATION:https://meet.google.com/abc-defg-hij', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      return (await ingestInvitation(env.DB, { ownerId, agentId: agent.id, raw })).invitation;
    },
    rows: () => listInboxInvitations(env.DB, ownerId),
    occurrences: () => listMeetingOccurrences(env.DB, ownerId),
    approve: async (id: string, recipientListRevision = 1) => {
      return worker.fetch(new Request(`${origin}/api/inbox/${id}/approve`, { method: 'POST', headers, body: JSON.stringify({ workspaceId: workspace.id, recipientListRevision }) }), env as never);
    },
  };
}

it('keeps only the latest sequence for this owner, agent and organizer', async () => {
  const a = await inbox(), b = await inbox();
  const initial = await a.deliver(0), other = await b.deliver(0);
  const moved = await a.deliver(1, '16');
  expect(moved).toMatchObject({ id: initial.id, sequence: 1, title: 'Review at 16', startsAtUtc: Date.UTC(2026,11,12,16), state: 'needs_approval' });
  await a.deliver(0); await a.deliver(1, '18', 'CANCEL');
  expect(await a.rows()).toEqual([moved]);
  expect(await b.rows()).toEqual([other]);
  const separate = await a.deliver(2, '18', 'CANCEL', 'different@example.org');
  expect(separate).toMatchObject({ state: 'needs_approval', newOrganizer: true });
  expect(await a.rows()).toEqual(expect.arrayContaining([moved, separate]));
  expect(await a.deliver(2, '16', 'CANCEL')).toMatchObject({ id: initial.id, state: 'cancelled' });
  expect((await a.approve(initial.id)).status).toBe(409);
});

it('retires the approved occurrence until fresh approval, then honors cancellation', async () => {
  const a = await inbox();
  const { id } = await a.deliver(0);
  expect((await a.approve(id)).status).toBe(200);
  const moved = await a.deliver(1, '16');
  expect(moved).toMatchObject({ id, state: 'needs_approval', issue: expect.stringMatching(/organizer changed/i) });
  expect(await a.visibleDetails()).toMatchSnapshot('rescheduled inbox');
  expect(await a.occurrences()).toMatchObject([{ state: 'cancelled' }]);
  expect((await a.approve(id)).status).toBe(409);
  expect((await a.approve(id, moved.recipientListRevision)).status).toBe(200);
  expect(await a.occurrences()).toEqual(expect.arrayContaining([expect.objectContaining({ state: 'scheduled', startsAtUtc: moved.startsAtUtc })]));
  await a.deliver(2, '16', 'CANCEL');
  expect(await a.rows()).toMatchObject([{ id, state: 'cancelled' }]);
  expect(await a.visibleDetails()).toMatchSnapshot('cancelled inbox');
  expect((await a.occurrences()).map(row => row.state)).toEqual(['cancelled', 'cancelled']);
  expect((await a.approve(id)).status).toBe(409);
});
