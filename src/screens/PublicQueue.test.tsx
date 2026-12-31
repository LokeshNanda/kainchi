import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { PublicQueueData } from '../lib/sync';

const mocks = vi.hoisted(() => ({
  fetchPublicQueue: vi.fn(),
  joinPublicQueue: vi.fn(),
  leavePublicQueue: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../lib/sync', () => mocks);

import PublicQueue from './PublicQueue';

type Entry = PublicQueueData['entries'][number];

const entry = (id: string, token: number, name: string, fields: Partial<Entry> = {}): Entry => ({
  id,
  token,
  name,
  status: 'waiting',
  preferredStaffId: null,
  staffId: null,
  joinedAt: new Date(Date.now() - (600 - token) * 1000).toISOString(),
  startedAt: null,
  finishedAt: null,
  serviceCount: 0,
  knownMinutes: 0,
  unmeasured: false,
  ...fields,
});

const queue = (entries: Entry[]): PublicQueueData => ({
  salon: { name: 'Raj Salon', avgServiceMinutes: 20 },
  staff: [{ id: 'imran', name: 'Imran' }],
  services: [],
  entries,
});

beforeEach(() => {
  localStorage.clear();
  for (const mock of Object.values(mocks)) mock.mockReset();
});
afterEach(cleanup);

describe('customer link', () => {
  it('lets a customer who joined leave the queue again, with two taps', async () => {
    const user = userEvent.setup();
    mocks.fetchPublicQueue.mockResolvedValue(queue([]));
    mocks.joinPublicQueue.mockResolvedValue({ id: 'e501', token: 501, leaveCode: 'secret' });
    mocks.leavePublicQueue.mockResolvedValue(true);
    render(<PublicQueue slug="abc" />);

    await user.click(await screen.findByRole('button', { name: 'Join the queue' }));
    await user.type(await screen.findByLabelText('Customer name'), 'Ravi');
    mocks.fetchPublicQueue.mockResolvedValue(queue([entry('e501', 501, 'Ravi')]));
    await user.click(screen.getByRole('button', { name: 'Join the queue' }));

    const ticket = await screen.findByTestId('my-ticket');
    await user.click(within(ticket).getByRole('button', { name: 'Leave the queue' }));
    expect(mocks.leavePublicQueue).not.toHaveBeenCalled();
    mocks.fetchPublicQueue.mockResolvedValue(queue([]));
    await user.click(within(ticket).getByRole('button', { name: 'Tap again to leave' }));

    await waitFor(() => expect(mocks.leavePublicQueue).toHaveBeenCalledWith('abc', 'e501', 'secret'));
    await waitFor(() => expect(screen.queryByTestId('my-ticket')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Join the queue' })).toBeInTheDocument();
  });

  it('tells a customer they were called and missed, and does not make others wait for them', async () => {
    localStorage.setItem(
      'kainchi.ticket.abc',
      JSON.stringify({ id: 'e501', token: 501, day: new Date().toDateString(), leaveCode: 'secret' }),
    );
    mocks.fetchPublicQueue.mockResolvedValue(
      queue([entry('e501', 501, 'Ravi', { missedAt: new Date().toISOString() }), entry('e502', 502, 'Mohan')]),
    );
    render(<PublicQueue slug="abc" />);

    expect(await within(await screen.findByTestId('my-ticket')).findByText(/you were not here/)).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('Mohan')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Next')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Not here')).toBeInTheDocument();
  });

  it('offers no leave button on a ticket from before leave codes existed', async () => {
    localStorage.setItem('kainchi.ticket.abc', JSON.stringify({ id: 'e501', token: 501, day: new Date().toDateString() }));
    mocks.fetchPublicQueue.mockResolvedValue(queue([entry('e501', 501, 'Ravi')]));
    render(<PublicQueue slug="abc" />);

    await screen.findByTestId('my-ticket');
    expect(screen.queryByRole('button', { name: 'Leave the queue' })).not.toBeInTheDocument();
  });
});
