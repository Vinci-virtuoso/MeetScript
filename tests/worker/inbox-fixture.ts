import { env } from 'cloudflare:test';
import { signAccessToken } from 'loginbase';
import { expect } from 'vitest';
import { createAgent, createWorkspace, findOrCreateUser, ingestInvitation, listInboxInvitations, listMeetingOccurrences } from '../../src/db/index.js';
import worker from '../../src/server/app.js';

export async function inbox(provenance: import('../../src/db/inbox.js').SenderProvenance = { kind: 'trusted', organizerEmail: 'host@example.org' }) {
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
      const raw = [`From: ${address}`, 'Subject: Calendar update', 'Content-Type: text/calendar', '', 'BEGIN:VCALENDAR', `METHOD:${method}`, 'BEGIN:VEVENT', 'UID:shared', `SEQUENCE:${sequence}`, `SUMMARY:Review at ${hour}`, `DTSTART:20991212T${hour}0000Z`, `DTEND:20991212T${hour}4500Z`, `ORGANIZER:mailto:${address}`, 'LOCATION:https://meet.google.com/abc-defg-hij', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      return (await ingestInvitation(env.DB, { ownerId, agentId: agent.id, raw, provenance })).invitation;
    },
    reject: (id: string) => worker.fetch(new Request(`${origin}/api/inbox/${id}/reject`, { method: 'POST', headers, body: '{}' }), env as never),
    rows: () => listInboxInvitations(env.DB, ownerId),
    occurrences: () => listMeetingOccurrences(env.DB, ownerId),
    approve: async (id: string, recipientListRevision = 1) => {
      return worker.fetch(new Request(`${origin}/api/inbox/${id}/approve`, { method: 'POST', headers, body: JSON.stringify({ workspaceId: workspace.id, recipientListRevision }) }), env as never);
    },
  };
}

