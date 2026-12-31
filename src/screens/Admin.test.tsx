import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminOverview } from '../lib/admin';
import { localToday } from '../lib/license';
import type { SyncStatus } from '../lib/sync';

const mocks = vi.hoisted(() => ({
  status: null as unknown,
  fetchOverview: vi.fn(),
  saveLicense: vi.fn(),
  setAdmin: vi.fn(),
}));

vi.mock('../lib/sync', () => ({
  startSync: () => undefined,
  syncNow: async () => undefined,
  signOut: async () => undefined,
  sendSignInLink: async () => null,
  verifySignInCode: async () => null,
  useSyncStatus: () => mocks.status,
}));
vi.mock('../lib/admin', () => ({
  fetchOverview: mocks.fetchOverview,
  saveLicense: mocks.saveLicense,
  setAdmin: mocks.setAdmin,
}));

import Admin from './Admin';

function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return localToday(d);
}

const signedIn = (isAdmin: boolean): SyncStatus => ({
  available: true,
  email: 'boss@example.com',
  state: 'idle',
  pending: 0,
  lastSyncedAt: null,
  error: null,
  ready: true,
  account: { email: 'boss@example.com', isAdmin, license: null },
});

const salon = (id: string, salonName: string, fields: Partial<AdminOverview['salons'][number]> = {}) => ({
  id,
  salonName,
  ownerEmail: `${id}@example.com`,
  plan: 'paid' as const,
  validUntil: day(60),
  suspended: false,
  notes: '',
  setUp: true,
  createdAt: '2026-12-01T00:00:00Z',
  lastActivityAt: '2026-12-30T10:00:00Z',
  ...fields,
});

const overview: AdminOverview = {
  salons: [
    salon('a', 'Raj Salon'),
    salon('b', 'Style Hub', { validUntil: day(3), plan: 'trial' }),
    salon('c', 'Old Cuts', { validUntil: day(-10) }),
    salon('d', 'Paused Place', { suspended: true, setUp: false, lastActivityAt: null }),
  ],
  people: [
    { id: '1', email: 'boss@example.com', isAdmin: true, createdAt: '2026-12-01T00:00:00Z', lastSignInAt: null },
    { id: '2', email: 'helper@example.com', isAdmin: false, createdAt: '2026-12-02T00:00:00Z', lastSignInAt: null },
  ],
  pendingAdmins: [],
};

beforeEach(() => {
  mocks.status = signedIn(true);
  mocks.fetchOverview.mockReset().mockResolvedValue(overview);
  mocks.saveLicense.mockReset().mockResolvedValue(undefined);
  mocks.setAdmin.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('admin page', () => {
  it('turns away someone who is signed in but is not an admin', async () => {
    mocks.status = signedIn(false);
    render(<Admin />);
    expect(await screen.findByText('Not an admin')).toBeInTheDocument();
    expect(mocks.fetchOverview).not.toHaveBeenCalled();
  });

  it('asks for sign-in first', () => {
    mocks.status = { ...signedIn(false), email: null, account: null };
    render(<Admin />);
    expect(screen.getByText('Sign in with an admin email.')).toBeInTheDocument();
  });

  it('counts salons by where their plan stands, and filters by it', async () => {
    const user = userEvent.setup();
    render(<Admin />);
    await screen.findByText('Raj Salon');
    expect(screen.getByTestId('count-active')).toHaveTextContent('1');
    expect(screen.getByTestId('count-ending')).toHaveTextContent('1');
    expect(screen.getByTestId('count-expired')).toHaveTextContent('1');
    expect(screen.getByTestId('count-suspended')).toHaveTextContent('1');
    expect(screen.getByText('Ends in 3d')).toBeInTheDocument();
    expect(screen.getByText('Owner has not set up yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '1 Expired' }));
    expect(screen.getByText('Old Cuts')).toBeInTheDocument();
    expect(screen.queryByText('Raj Salon')).not.toBeInTheDocument();
  });

  it('registers a new salon on a 14-day trial by default', async () => {
    const user = userEvent.setup();
    render(<Admin />);
    await user.click(await screen.findByRole('button', { name: 'Add a salon' }));
    await user.type(screen.getByLabelText(/Owner's email/), ' New@Example.com ');
    await user.type(screen.getByLabelText('Salon name'), 'New Look');
    await user.click(screen.getByRole('button', { name: 'Add salon' }));
    expect(mocks.saveLicense).toHaveBeenCalledWith({
      id: null,
      ownerEmail: 'New@Example.com',
      salonName: 'New Look',
      plan: 'trial',
      validUntil: day(14),
      suspended: false,
      notes: '',
    });
    // Back on the list, freshly loaded.
    expect(await screen.findByText('Raj Salon')).toBeInTheDocument();
    expect(mocks.fetchOverview).toHaveBeenCalledTimes(2);
  });

  it('puts a salon on hold, and keeps the email of a set-up salon fixed', async () => {
    const user = userEvent.setup();
    render(<Admin />);
    await user.click(await screen.findByText('Raj Salon'));
    expect(screen.getByLabelText(/Owner's email/)).toBeDisabled();
    await user.click(screen.getByLabelText('On hold'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(mocks.saveLicense).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', suspended: true }));
  });

  it('shows what went wrong when a save is refused', async () => {
    mocks.saveLicense.mockRejectedValue(new Error('This email already has a salon. One email runs one salon.'));
    const user = userEvent.setup();
    render(<Admin />);
    await user.click(await screen.findByRole('button', { name: 'Add a salon' }));
    await user.type(screen.getByLabelText(/Owner's email/), 'a@example.com');
    await user.type(screen.getByLabelText('Salon name'), 'Twice');
    await user.click(screen.getByRole('button', { name: 'Add salon' }));
    expect(await screen.findByText(/already has a salon/)).toBeInTheDocument();
  });

  it('promotes a person, and asks twice before removing an admin', async () => {
    const user = userEvent.setup();
    render(<Admin />);
    await user.click(await screen.findByRole('tab', { name: 'People' }));
    const helper = screen.getByText('helper@example.com').closest('li')!;
    await user.click(within(helper).getByRole('button', { name: 'Make admin' }));
    expect(mocks.setAdmin).toHaveBeenCalledWith('helper@example.com', true);

    const boss = screen.getByText('boss@example.com').closest('li')!;
    await user.click(within(boss).getByRole('button', { name: 'Remove admin' }));
    expect(mocks.setAdmin).toHaveBeenCalledTimes(1);
    await user.click(within(boss).getByRole('button', { name: 'Remove admin' }));
    expect(mocks.setAdmin).toHaveBeenLastCalledWith('boss@example.com', false);
  });
});
