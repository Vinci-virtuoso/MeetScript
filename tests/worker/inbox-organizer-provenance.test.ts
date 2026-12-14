import { it, expect } from 'vitest';
import { inbox } from './inbox-fixture.js';

it('keeps a trusted signal for another organizer in review and fences older proposals', async () => {
  const a = await inbox({ kind: 'trusted', organizerEmail: 'other@example.org' });
  const first = await a.deliver(0);
  expect((await a.approve(first.id)).status).toBe(200);
  const older = await a.deliver(1, '16', 'CANCEL');
  const newer = await a.deliver(2, '17');
  expect(await a.occurrences()).toMatchObject([{ state: 'scheduled' }]);
  expect((await a.approve(newer.id)).status).toBe(200);
  const canonical = (await a.rows()).find(row => row.id === first.id)!;
  expect((await a.approve(first.id, canonical.recipientListRevision)).status).toBe(200);
  const schedule = await a.occurrences();
  expect((await a.approve(older.id)).status).toBe(409);
  expect(await a.occurrences()).toEqual(schedule);
});

it.each(['REQUEST', 'CANCEL'])('requires an owner decision for an unknown %s', async method => {
  const a = await inbox({ kind: 'unknown' });
  const b = await inbox({ kind: 'unknown' });
  const first = await a.deliver(0);
  expect((await a.approve(first.id)).status).toBe(200);
  const approved = await a.rows();
  const proposal = await a.deliver(1, '16', method);
  expect(proposal.id).not.toBe(first.id);
  expect(proposal).toMatchObject({ state: 'needs_approval', issue: expect.stringMatching(/unverified/i) });
  expect(await a.rows()).toContainEqual(approved[0]);
  expect((await b.approve(proposal.id)).status).toBe(404);
  expect((await a.reject(proposal.id)).status).toBe(200);
  expect((await a.deliver(1, '16', method)).state).toBe('rejected');
  expect((await a.approve(proposal.id)).status).toBe(409);
  expect(await a.occurrences()).toMatchObject([{ state: 'scheduled' }]);
  const next = await a.deliver(2, '17', method);
  expect((await a.approve(next.id)).status).toBe(200);
  expect(await a.occurrences()).toMatchObject([{ state: 'cancelled' }]);
  const canonical = (await a.rows()).find(row => row.id === first.id)!;
  expect(canonical).toMatchObject({ sequence: 2, state: method === 'REQUEST' ? 'needs_approval' : 'cancelled' });
  if (method === 'REQUEST') expect((await a.approve(first.id, canonical.recipientListRevision)).status).toBe(200);
});
