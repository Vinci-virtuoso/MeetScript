import { it, expect } from 'vitest';
import { inbox } from './inbox-fixture.js';

it('keeps only the latest sequence for this owner, agent and organizer', async () => {
  const a = await inbox(), b = await inbox();
  const initial = await a.deliver(0), other = await b.deliver(0);
  const moved = await a.deliver(1, '16');
  expect(moved).toMatchObject({ id: initial.id, sequence: 1, title: 'Review at 16', startsAtUtc: Date.UTC(2099,11,12,16), state: 'needs_approval' });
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
