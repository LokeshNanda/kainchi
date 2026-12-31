import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './i18n';
import App from './App';
import { db } from './db';
import { undoBill, UNDO_WINDOW_MS } from './lib/bills';

type User = ReturnType<typeof userEvent.setup>;

async function runSetup(user: User, opts: { allowOverride?: boolean } = {}) {
  await user.type(await screen.findByLabelText('Salon name'), 'Raj Salon');
  await user.click(screen.getByRole('button', { name: 'Next' }));

  if (opts.allowOverride) await user.click(screen.getByLabelText(/Staff can change the amount/));
  await user.click(screen.getByRole('button', { name: 'Next' }));

  await user.type(screen.getByLabelText('Percent of each bill'), '40');
  await user.click(screen.getByRole('button', { name: 'Next' }));

  await user.type(screen.getByLabelText('Name'), 'Imran');
  await user.type(screen.getByLabelText('4-digit PIN'), '1234');
  await user.click(screen.getByRole('button', { name: 'Add staff' }));
  await user.click(screen.getByRole('button', { name: 'Start using Kainchi' }));
}

async function signIn(user: User, pin = '1234') {
  // Wait for the tiles first: the setup screen also has a "Remove Imran" button.
  await screen.findByText('Who are you?', {}, { timeout: 4000 });
  await user.click(await screen.findByRole('button', { name: 'Imran' }));
  for (const digit of pin) await user.click(screen.getByRole('button', { name: digit }));
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe('setup and counter flow', () => {
  it('sets up a salon, records a cash bill with commission, and returns to the tiles', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Shave ₹50' }));
    expect(screen.getByTestId('total')).toHaveTextContent('₹150');
    await user.click(screen.getByRole('button', { name: 'Cash' }));

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    const bills = await db.bills.toArray();
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({
      paymentMode: 'cash',
      totalPaise: 15000,
      commissionPaise: 6000,
      status: 'active',
      priceOverridden: false,
    });
    expect(bills[0].items.map((i) => i.serviceName)).toEqual(['Haircut', 'Shave']);

    // The confirmation clears itself and the next person can sign in.
    expect(await screen.findByText('Who are you?', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('rejects a wrong PIN', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user, '9999');

    expect(await screen.findByText('Wrong PIN. Try again.')).toBeInTheDocument();
    expect(screen.queryByText('Tap the services done')).not.toBeInTheDocument();
  });

  it('lets staff undo from the confirmation, keeping the bill as cancelled', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'UPI' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    // Back on the entry screen for the same person, and the bill is kept as cancelled.
    expect(await screen.findByText('Tap the services done')).toBeInTheDocument();
    const bills = await db.bills.toArray();
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({ status: 'cancelled', cancelReason: 'undo', cancelledBy: bills[0].staffId });
  });

  it('shows the day totals for the signed-in staff member', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await screen.findByText('Who are you?', {}, { timeout: 4000 });

    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'My day' }));

    expect(await screen.findByText('₹40')).toBeInTheDocument();
    expect(screen.getByText('Customers').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Billed').nextSibling).toHaveTextContent('₹100');
  });

  it('applies a changed amount and makes percentage commission follow it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user, { allowOverride: true });
    await signIn(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Change amount' }));
    const amount = screen.getByLabelText('Amount charged (₹)');
    await user.clear(amount);
    await user.type(amount, '80');
    await user.click(screen.getByRole('button', { name: 'Cash' }));

    await waitFor(async () => expect(await db.bills.count()).toBe(1));
    const [bill] = await db.bills.toArray();
    expect(bill).toMatchObject({ totalPaise: 8000, commissionPaise: 3200, priceOverridden: true });
  });

  it('hides the change amount option unless the owner allowed it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    expect(screen.queryByRole('button', { name: 'Change amount' })).not.toBeInTheDocument();
  });
});

describe('undoBill', () => {
  it('refuses once the undo window has passed, and refuses other staff', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await waitFor(async () => expect(await db.bills.count()).toBe(1));
    const [bill] = await db.bills.toArray();

    const late = new Date(new Date(bill.createdAt).getTime() + UNDO_WINDOW_MS + 1000);
    expect(await undoBill(bill.id, bill.staffId, late)).toBe(false);
    expect(await undoBill(bill.id, 'someone-else')).toBe(false);
    expect((await db.bills.get(bill.id))?.status).toBe('active');
  });
});
