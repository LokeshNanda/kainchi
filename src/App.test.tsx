import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import './i18n';
import App from './App';
import { db } from './db';
import { cancelBill, createBill, DayClosedError, undoBill, UNDO_WINDOW_MS } from './lib/bills';
import { closeDay } from './lib/dayClose';

type User = ReturnType<typeof userEvent.setup>;

async function runSetup(user: User, opts: { allowOverride?: boolean } = {}) {
  await user.type(await screen.findByLabelText('Salon name'), 'Raj Salon');
  await user.type(screen.getByLabelText(/Owner PIN/), '0000');
  await user.click(screen.getByRole('button', { name: 'Next' }));

  if (opts.allowOverride) await user.click(screen.getByLabelText(/Staff can change the amount/));
  await user.click(screen.getByRole('button', { name: 'Next' }));

  await user.type(screen.getByLabelText('Percent of each bill'), '40');
  await user.click(screen.getByRole('button', { name: 'Next' }));

  await user.type(screen.getByLabelText('Name'), 'Imran');
  await user.type(screen.getByLabelText('4-digit PIN'), '1234');
  await user.click(screen.getByRole('button', { name: 'Add staff' }));
  await user.type(screen.getByLabelText('Name'), 'Sameer');
  await user.type(screen.getByLabelText('4-digit PIN'), '5678');
  await user.click(screen.getByRole('button', { name: 'Add staff' }));
  await user.click(screen.getByRole('button', { name: 'Start using Kainchi' }));
}

async function signIn(user: User, pin = '1234') {
  // Wait for the tiles first: the setup screen also has a "Remove Imran" button.
  await screen.findByText('Who are you?', {}, { timeout: 4000 });
  await user.click(await screen.findByRole('button', { name: 'Imran' }));
  for (const digit of pin) await user.click(screen.getByRole('button', { name: digit }));
}

/** Imran records one Rs 100 cash haircut, and the app returns to the tiles. */
async function recordHaircut(user: User) {
  await signIn(user);
  await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
  await user.click(screen.getByRole('button', { name: 'Cash' }));
  await screen.findByText('Who are you?', {}, { timeout: 4000 });
}

async function openOwner(user: User, pin = '0000') {
  await screen.findByText('Who are you?', {}, { timeout: 4000 });
  await user.click(screen.getByRole('button', { name: 'Owner' }));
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

describe('owner screens', () => {
  /** Records one Rs 100 cash haircut by Imran, then opens the owner screen. */
  async function billThenOpenOwner(user: User, ownerPin = '0000') {
    await runSetup(user);
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Owner' }));
    for (const digit of ownerPin) await user.click(screen.getByRole('button', { name: digit }));
  }

  it('keeps the owner screen behind the owner PIN', async () => {
    const user = userEvent.setup();
    render(<App />);
    await billThenOpenOwner(user, '1234');

    expect(await screen.findByText('Wrong PIN. Try again.')).toBeInTheDocument();
    expect(screen.queryByText('Total income')).not.toBeInTheDocument();
  });

  it('shows the day totals with the cash and UPI split', async () => {
    const user = userEvent.setup();
    render(<App />);
    await billThenOpenOwner(user);

    await waitFor(() => expect(screen.getByTestId('owner-total')).toHaveTextContent('₹100'));
    expect(screen.getByTestId('owner-cash')).toHaveTextContent('₹100');
    expect(screen.getByTestId('owner-upi')).toHaveTextContent('₹0');
    expect(screen.getByTestId('owner-customers')).toHaveTextContent('1');
    expect(screen.getByText(/Commission: ₹40/)).toBeInTheDocument();
  });

  it('corrects the payment mode by replacing the bill, keeping its lines and commission', async () => {
    const user = userEvent.setup();
    render(<App />);
    await billThenOpenOwner(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(await screen.findByRole('radio', { name: 'UPI' }));
    await user.click(screen.getByRole('button', { name: 'Save correction' }));

    await waitFor(() => expect(screen.getByTestId('owner-upi')).toHaveTextContent('₹100'));
    expect(screen.getByTestId('owner-cash')).toHaveTextContent('₹0');
    expect(screen.getByTestId('owner-customers')).toHaveTextContent('1');

    const bills = await db.bills.toArray();
    expect(bills).toHaveLength(2);
    const old = bills.find((b) => b.status === 'cancelled')!;
    const fresh = bills.find((b) => b.status === 'active')!;
    expect(old).toMatchObject({ paymentMode: 'cash', cancelledBy: 'owner', cancelReason: 'corrected' });
    expect(fresh).toMatchObject({
      paymentMode: 'upi',
      replacesBillId: old.id,
      staffId: old.staffId,
      businessDate: old.businessDate,
      totalPaise: 10000,
      commissionPaise: 4000,
      priceOverridden: false,
    });
  });

  it('moves a bill to another staff member and changes the amount', async () => {
    const user = userEvent.setup();
    render(<App />);
    await billThenOpenOwner(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(await screen.findByRole('radio', { name: 'Sameer' }));
    const amount = screen.getByLabelText('Amount charged (₹)');
    await user.clear(amount);
    await user.type(amount, '90');
    await user.click(screen.getByRole('button', { name: 'Save correction' }));

    await waitFor(() => expect(screen.getByTestId('owner-total')).toHaveTextContent('₹90'));
    const sameer = (await db.staff.toArray()).find((s) => s.name === 'Sameer')!;
    const fresh = (await db.bills.toArray()).find((b) => b.status === 'active')!;
    expect(fresh).toMatchObject({ staffId: sameer.id, totalPaise: 9000, commissionPaise: 3600, priceOverridden: true });
    expect(screen.getByText('Amount changed')).toBeInTheDocument();
  });

  it('cancels a bill only with a reason, and takes it out of the totals', async () => {
    const user = userEvent.setup();
    render(<App />);
    await billThenOpenOwner(user);

    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel this entry' }));
    await user.click(screen.getByRole('button', { name: 'Cancel entry' }));
    expect(await screen.findByText('Enter a reason')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Reason for cancelling'), 'Entered twice');
    await user.click(screen.getByRole('button', { name: 'Cancel entry' }));

    // Wait for the list first: the totals read as zero while the screen is still loading.
    expect(await screen.findByText('Cancelled: Entered twice')).toBeInTheDocument();
    expect(screen.getByTestId('owner-total')).toHaveTextContent('₹0');
    expect(screen.getByTestId('owner-customers')).toHaveTextContent('0');
    const bills = await db.bills.toArray();
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({ status: 'cancelled', cancelledBy: 'owner', cancelReason: 'Entered twice' });
  });
});

describe('closing the day', () => {
  it('records the cash tally, locks the day, and unlocks it on reopen', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await recordHaircut(user);
    await openOwner(user);

    await user.click(await screen.findByRole('button', { name: 'Close the day' }));
    await waitFor(() => expect(screen.getByTestId('close-expected')).toHaveTextContent('₹100'));
    await user.type(screen.getByLabelText(/Cash counted/), '80');
    expect(screen.getByTestId('close-difference')).toHaveTextContent('Short by ₹20');
    await user.type(screen.getByLabelText('Note (optional)'), 'Gave change from the drawer');
    await user.click(screen.getByRole('button', { name: 'Close the day' }));

    expect(await screen.findByText('Day closed')).toBeInTheDocument();
    expect(screen.getByTestId('closed-difference')).toHaveTextContent('Short by ₹20');
    const closes = await db.dayCloses.toArray();
    expect(closes).toHaveLength(1);
    expect(closes[0]).toMatchObject({
      expectedCashPaise: 10000,
      countedCashPaise: 8000,
      upiTotalPaise: 0,
      note: 'Gave change from the drawer',
      reopenedAt: null,
    });

    // Locked: the entry cannot be opened, and the counter refuses new bills.
    expect(screen.queryByRole('button', { name: 'Haircut ₹100' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New entry' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Exit/ }));
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Haircut ₹100' }));
    expect(await screen.findByText('Today is closed. Ask the owner to reopen it.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cash' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Exit/ }));

    // Reopening takes two taps and makes entries correctable again.
    await openOwner(user);
    await user.click(await screen.findByRole('button', { name: 'Reopen day' }));
    await user.click(screen.getByRole('button', { name: 'Tap again to reopen' }));
    expect(await screen.findByRole('button', { name: 'Haircut ₹100' })).toBeInTheDocument();
    expect((await db.dayCloses.toArray())[0].reopenedAt).not.toBeNull();
    expect(await db.bills.count()).toBe(1);
  });

  it('refuses to add a bill to a closed day even if the screen is bypassed', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await recordHaircut(user);
    const [salon] = await db.salon.toArray();
    const [bill] = await db.bills.toArray();
    const staff = (await db.staff.get(bill.staffId))!;
    const services = await db.services.toArray();
    await closeDay({ salon, businessDate: bill.businessDate, countedCashPaise: 10000, note: '' });

    await expect(createBill({ salon, staff, services: [services[0]], paymentMode: 'cash' })).rejects.toThrow(
      DayClosedError,
    );
    expect(await cancelBill(bill.id, 'test')).toBe(false);
    expect(await db.bills.count()).toBe(1);
  });
});

describe('settings', () => {
  async function openSettings(user: User) {
    await openOwner(user);
    await user.click(await screen.findByRole('button', { name: 'Settings' }));
  }

  /** Goes from the settings list back to the name tiles. */
  async function leaveSettings(user: User) {
    // Wait for the list: an edit form has its own Back button while it is still saving.
    await screen.findByRole('tab', { name: 'Salon' });
    await user.click(screen.getByRole('button', { name: /Back/ }));
    await user.click(await screen.findByRole('button', { name: /Exit/ }));
  }

  it('changes a price and a staff commission rate, and new bills use them', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await openSettings(user);

    await user.click(await screen.findByRole('button', { name: /Haircut ₹100/ }));
    const price = screen.getByLabelText('Price (₹)');
    await user.clear(price);
    await user.type(price, '120');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await user.click(await screen.findByRole('tab', { name: 'Staff' }));
    await user.click(await screen.findByRole('button', { name: /Imran/ }));
    const percent = screen.getByLabelText('Percent of each bill');
    expect(percent).toHaveValue('40');
    await user.clear(percent);
    await user.type(percent, '50');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await leaveSettings(user);

    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Haircut ₹120' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await waitFor(async () => expect(await db.bills.count()).toBe(1));
    expect((await db.bills.toArray())[0]).toMatchObject({ totalPaise: 12000, commissionPaise: 6000 });
  });

  it('gives a service its own commission that replaces the staff rate', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await openSettings(user);

    await user.click(await screen.findByRole('button', { name: /Facial ₹300/ }));
    await user.selectOptions(screen.getByLabelText('Commission'), 'fixed_per_service');
    await user.type(screen.getByLabelText('Rupees per service'), '50');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await leaveSettings(user);

    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Facial ₹300' }));
    await user.click(screen.getByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'UPI' }));
    await waitFor(async () => expect(await db.bills.count()).toBe(1));
    // Rs 50 fixed for the facial, plus 40% of the Rs 100 haircut.
    expect((await db.bills.toArray())[0]).toMatchObject({ totalPaise: 40000, commissionPaise: 9000 });
  });

  it('adds a staff member who can then sign in, and hides one who has left', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await openSettings(user);
    await user.click(await screen.findByRole('tab', { name: 'Staff' }));

    await user.click(await screen.findByRole('button', { name: 'Add staff' }));
    await user.type(screen.getByLabelText('Name'), 'Arif');
    await user.type(screen.getByLabelText('4-digit PIN'), '4321');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await user.click(await screen.findByRole('button', { name: /Sameer/ }));
    await user.click(screen.getByLabelText('Working here'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await leaveSettings(user);

    await screen.findByText('Who are you?');
    await user.click(await screen.findByRole('button', { name: 'Arif' }));
    expect(screen.queryByRole('button', { name: 'Sameer' })).not.toBeInTheDocument();
    for (const digit of '4321') await user.click(screen.getByRole('button', { name: digit }));
    expect(await screen.findByText('Tap the services done')).toBeInTheDocument();
    const arif = (await db.staff.toArray()).find((s) => s.name === 'Arif')!;
    expect(arif).toMatchObject({ commissionType: 'percent', commissionValue: 4000, active: true });
  });

  it('in owner-only mode, staff can only view and the owner enters bills for them', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await openSettings(user);
    await user.click(await screen.findByRole('tab', { name: 'Salon' }));
    await user.click(screen.getByRole('radio', { name: 'Only the owner' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Back/ }));

    await user.click(await screen.findByRole('button', { name: 'New entry' }));
    await user.click(await screen.findByRole('button', { name: 'Sameer' }));
    await user.click(await screen.findByRole('button', { name: 'Shave ₹50' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await waitFor(() => expect(screen.getByTestId('owner-total')).toHaveTextContent('₹50'));
    const sameer = (await db.staff.toArray()).find((s) => s.name === 'Sameer')!;
    expect((await db.bills.toArray())[0]).toMatchObject({ staffId: sameer.id, totalPaise: 5000 });
    await user.click(screen.getByRole('button', { name: /Exit/ }));

    // Staff land on their own day, with no way to add or undo.
    await screen.findByText('Who are you?');
    await user.click(await screen.findByRole('button', { name: 'Sameer' }));
    for (const digit of '5678') await user.click(screen.getByRole('button', { name: digit }));
    expect(await screen.findByText('My commission')).toBeInTheDocument();
    expect(await screen.findByText('Shave')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.queryByText('Tap the services done')).not.toBeInTheDocument();
  });
});

describe('reports', () => {
  it('shows income and commission per staff member, and shares the commission as text', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    await runSetup(user);
    await recordHaircut(user);
    await openOwner(user);
    await user.click(await screen.findByRole('button', { name: /Reports/ }));

    await waitFor(() => expect(screen.getByTestId('report-total')).toHaveTextContent('₹100'));
    const rows = screen.getAllByTestId('report-staff');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Imran')).toBeInTheDocument();
    expect(within(rows[0]).getByText('1 customer')).toBeInTheDocument();
    expect(within(rows[0]).getByText('₹40')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Sameer')).toBeInTheDocument();
    expect(within(rows[1]).getByText('0 customers')).toBeInTheDocument();
    // Seven day rows for the default range, with today carrying the income.
    expect(screen.getAllByLabelText(/: ₹/)).toHaveLength(7);
    expect(screen.getByText('1 time')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Share commission' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain('Raj Salon');
    expect(text).toContain('Imran: 1 customer, Billed ₹100, Commission ₹40');
    expect(text).toContain('Sameer: 0 customers, Billed ₹0, Commission ₹0');
  });
});

describe('an owner who also serves customers', () => {
  it('works alone with no staff, bills with the owner PIN, and earns no commission', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    await user.type(await screen.findByLabelText('Salon name'), 'Raj Salon');
    await user.type(screen.getByLabelText(/Owner PIN/), '0000');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(screen.getByLabelText('Percent of each bill'), '40');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    // No staff and no owner at the chair is refused. The owner alone is enough.
    await user.click(screen.getByRole('button', { name: 'Start using Kainchi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Add at least one staff member/);
    await user.click(screen.getByLabelText('I also serve customers'));
    await user.type(screen.getByLabelText(/Your name/), 'Raj');
    await user.click(screen.getByRole('button', { name: 'Start using Kainchi' }));

    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    const raj = (await db.staff.toArray())[0];
    expect(raj).toMatchObject({ name: 'Raj', isOwner: true, commissionType: 'none' });
    // A service with its own rate must still pay the owner nothing.
    const facial = (await db.services.toArray()).find((s) => s.name === 'Facial')!;
    await db.services.update(facial.id, { commissionTypeOverride: 'fixed_per_service', commissionValueOverride: 5000 });

    await user.click(await screen.findByRole('button', { name: 'Raj' }));
    for (const digit of '0000') await user.click(screen.getByRole('button', { name: digit }));
    await user.click(await screen.findByRole('button', { name: 'Facial ₹300' }));
    await user.click(screen.getByRole('button', { name: 'UPI' }));
    await waitFor(async () => expect(await db.bills.count()).toBe(1));
    expect((await db.bills.toArray())[0]).toMatchObject({ staffId: raj.id, totalPaise: 30000, commissionPaise: 0 });

    await openOwner(user);
    await user.click(await screen.findByRole('button', { name: /Reports/ }));
    await waitFor(() => expect(screen.getByTestId('report-total')).toHaveTextContent('₹300'));
    const row = screen.getByTestId('report-staff');
    expect(within(row).getByText('Owner')).toBeInTheDocument();
    expect(within(row).queryByText('Commission')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Share commission' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0] as string).not.toContain('Raj:');
  });

  it('can be added later from Settings, once', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await openOwner(user);
    await user.click(await screen.findByRole('button', { name: 'Settings' }));
    await user.click(await screen.findByRole('tab', { name: 'Staff' }));

    await user.click(await screen.findByRole('button', { name: 'Add yourself (owner)' }));
    expect(screen.queryByLabelText('Commission')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('4-digit PIN')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Your name/), 'Raj');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /Raj/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add yourself (owner)' })).not.toBeInTheDocument();
    const raj = (await db.staff.toArray()).find((s) => s.name === 'Raj')!;
    expect(raj).toMatchObject({ isOwner: true, commissionType: 'none', commissionValue: 0, active: true });
  });
});

describe('queue', () => {
  it('adds walk-ins, calls one to a chair, and the bill finishes that customer', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await screen.findByText('Who are you?', {}, { timeout: 4000 });

    await user.click(screen.getByRole('button', { name: 'Queue' }));
    expect(await screen.findByText('No one is waiting')).toBeInTheDocument();
    for (const name of ['Ravi', 'Mohan', 'Asif']) {
      await user.click(screen.getByRole('button', { name: 'Add customer' }));
      await user.type(await screen.findByLabelText('Customer name'), name);
      if (name === 'Ravi') await user.type(screen.getByLabelText('Phone (optional)'), '9876543210');
      await user.click(screen.getByRole('button', { name: 'Add to queue' }));
      await screen.findByText(name);
    }
    expect(screen.getByTestId('queue-waiting')).toHaveTextContent('3');
    // Two staff, so the first two are next and the third waits one usual service.
    const rows = screen.getAllByTestId('queue-waiting-row');
    expect(within(rows[0]).getByText('Next')).toBeInTheDocument();
    expect(within(rows[2]).getByText('About 20 min')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Call Ravi' }));
    await user.click(await screen.findByRole('button', { name: 'Imran' }));
    expect(within(await screen.findByTestId('queue-serving')).getByText('Ravi')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('queue-waiting')).toHaveTextContent('2'));

    // Imran cannot take a second customer while serving Ravi.
    await user.click(screen.getByRole('button', { name: 'Call Mohan' }));
    expect(await screen.findByRole('button', { name: 'Imran' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Back' }));

    await recordHaircut(user);
    const entries = await db.queueEntries.orderBy('id').toArray();
    const ravi = entries.find((e) => e.name === 'Ravi')!;
    const bill = (await db.bills.toArray())[0];
    expect(ravi).toMatchObject({ status: 'done', billId: bill.id, token: 1 });
    expect(bill.customerPhone).toBe('9876543210');
    expect(entries.find((e) => e.name === 'Mohan')).toMatchObject({ status: 'waiting', token: 2 });
  });

  it('counts a walk-in and an away stylist in the wait, and the bill frees the chair', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);

    // Imran seats a customer who never joined the queue.
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Start walk-in' }));
    expect(await screen.findByText('#1 Walk-in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start walk-in' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Exit/ }));

    await user.click(await screen.findByRole('button', { name: 'Queue' }));
    expect(within(await screen.findByTestId('queue-serving')).getByText('Walk-in')).toBeInTheDocument();
    // Sameer's chair is still free, so a newcomer would not wait.
    expect(screen.getByTestId('queue-new-wait')).toHaveTextContent('No wait');
    expect(screen.queryByRole('button', { name: 'Walk-in for Imran' })).not.toBeInTheDocument();

    // With Sameer away, the only chair is Imran's and it is busy.
    await user.click(screen.getByRole('button', { name: 'Mark Sameer away' }));
    await waitFor(() => expect(screen.getByTestId('queue-new-wait')).toHaveTextContent('About 20 min'));
    expect(screen.queryByRole('button', { name: 'Walk-in for Sameer' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));

    // The bill closes the walk-in like any queue customer.
    await recordHaircut(user);
    const bill = (await db.bills.toArray())[0];
    expect((await db.queueEntries.toArray())[0]).toMatchObject({ name: 'Walk-in', status: 'done', billId: bill.id });

    // Sameer sees he is marked away, and comes back with one tap.
    await user.click(await screen.findByRole('button', { name: /Sameer/ }));
    for (const digit of '5678') await user.click(screen.getByRole('button', { name: digit }));
    expect(await screen.findByText(/You are marked away/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I am back' }));
    expect(await screen.findByRole('button', { name: 'Start walk-in' })).toBeInTheDocument();
    const sameer = (await db.staff.toArray()).find((s) => s.name === 'Sameer')!;
    expect(sameer.awayDate ?? null).toBeNull();
  });

  it('passes over a customer who is not there, then takes them when they turn up', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Queue' }));
    for (const name of ['Ravi', 'Mohan', 'Asif']) {
      await user.click(await screen.findByRole('button', { name: 'Add customer' }));
      await user.type(await screen.findByLabelText('Customer name'), name);
      await user.click(screen.getByRole('button', { name: 'Add to queue' }));
      await screen.findByText(name);
    }
    await user.click(screen.getByRole('button', { name: 'Back' }));

    // Imran calls Ravi, who is not in the shop, and is offered Mohan instead.
    await signIn(user);
    expect(await screen.findByText('#1 Ravi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ravi is not here' }));
    expect(await screen.findByText('#2 Mohan')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Exit/ }));

    // Ravi keeps his token at the end of the list and holds up no one.
    await user.click(await screen.findByRole('button', { name: /^Queue/ }));
    const rows = await screen.findAllByTestId('queue-waiting-row');
    expect(rows.map((row) => within(row).getByText(/Ravi|Mohan|Asif/).textContent)).toEqual(['Mohan', 'Asif', 'Ravi']);
    expect(within(rows[1]).getByText('Next')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Not here')).toBeInTheDocument();
    expect(screen.getByTestId('queue-new-wait')).toHaveTextContent('About 20 min');

    // He arrives, and is called from the counter like anyone else.
    await user.click(screen.getByRole('button', { name: 'Call Ravi' }));
    expect(screen.queryByRole('button', { name: 'Not here' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Sameer' }));
    expect(within(await screen.findByTestId('queue-serving')).getByText('Ravi')).toBeInTheDocument();
    const ravi = (await db.queueEntries.toArray()).find((e) => e.name === 'Ravi')!;
    expect(ravi).toMatchObject({ status: 'serving', token: 1 });
    expect(ravi.missedAt ?? null).toBeNull();

    // Not here from the counter works the same way.
    await user.click(screen.getByRole('button', { name: 'Call Mohan' }));
    await user.click(await screen.findByRole('button', { name: 'Not here' }));
    await waitFor(async () =>
      expect((await db.queueEntries.toArray()).find((e) => e.name === 'Mohan')!.missedAt).toBeTruthy(),
    );
  });

  it('lets a customer say what they want, shows it in the queue, and ticks it on the bill', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Queue' }));
    await user.click(await screen.findByRole('button', { name: 'Add customer' }));
    await user.type(await screen.findByLabelText('Customer name'), 'Ravi');
    await user.click(screen.getByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Shave ₹50' }));
    await user.click(screen.getByRole('button', { name: 'Add to queue' }));
    expect(await screen.findByTestId('queue-picked')).toHaveTextContent('Haircut, Shave');
    expect((await db.queueEntries.toArray())[0].serviceIds).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Back' }));

    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Take' }));
    await screen.findByText('Serving');
    // Both services arrive ticked, and staff can still change them.
    expect(await screen.findByTestId('total')).toHaveTextContent('₹150');
    await user.click(screen.getByRole('button', { name: 'Shave ₹50' }));
    expect(screen.getByTestId('total')).toHaveTextContent('₹100');
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await screen.findByText(/Saved/i);
    const bills = await db.bills.toArray();
    expect(bills[0].items.map((i) => i.serviceName)).toEqual(['Haircut']);
  });

  it('puts the customer back in the chair when their bill is undone', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Queue' }));
    await user.click(await screen.findByRole('button', { name: 'Add customer' }));
    await user.type(await screen.findByLabelText('Customer name'), 'Ravi');
    await user.click(screen.getByRole('button', { name: 'Add to queue' }));
    await user.click(await screen.findByRole('button', { name: 'Back' }));

    // Imran takes the next customer from the entry screen itself.
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: 'Take' }));
    // "#1 Ravi" is on screen before and after, so wait for the label that only the taken state has.
    await screen.findByText('Serving');
    expect(screen.getByText('#1 Ravi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Haircut ₹100' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Tap the services done')).toBeInTheDocument();
    await waitFor(async () =>
      expect((await db.queueEntries.toArray())[0]).toMatchObject({ status: 'serving', billId: null }),
    );
  });

  it('lets a customer join from the customer screen and shows their number', async () => {
    const user = userEvent.setup();
    render(<App />);
    await runSetup(user);
    await screen.findByText('Who are you?', {}, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Queue' }));
    await user.click(await screen.findByRole('button', { name: 'Customer screen' }));
    expect(await screen.findByText('Live queue')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Join the queue' }));
    await user.click(await screen.findByRole('button', { name: 'Join the queue' }));
    expect(await screen.findByText('Enter the customer name')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Customer name'), 'Neha');
    await user.click(screen.getByRole('radio', { name: 'Sameer' }));
    await user.click(screen.getByRole('button', { name: 'Join the queue' }));

    expect(await screen.findByTestId('ticket-token')).toHaveTextContent('1');
    expect(screen.getByText('You are next. Please take a seat.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('1 waiting')).toBeInTheDocument();
    const sameer = (await db.staff.toArray()).find((s) => s.name === 'Sameer')!;
    expect((await db.queueEntries.toArray())[0]).toMatchObject({ name: 'Neha', preferredStaffId: sameer.id });
  });
});
