// Render check of the React screens in jsdom with a fake window.api (no Chrome on the build host).
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { notifications } from '@mantine/notifications';
import Calc from '../../src/shared/calc.js';
import Root from '../../src/renderer/Root.jsx';

const today = Calc.localDate(new Date());

// In-memory window.api with the same shapes as src/renderer/fs-api.js.
function fakeApi(seed) {
  let rows = seed.map((r, i) => ({ ...Object.fromEntries(Calc.COLUMNS.map((c) => [c, ''])), ...r, id: 'seed' + i, created_at: `${r.date}T0${i}:00:00.000Z` }));
  const api = {
    load: vi.fn(async () => ({ dataDir: 'data', months: [...new Set(rows.map((r) => Calc.monthOf(r.date)))].sort().reverse(), rows: rows.map((r) => ({ ...r })) })),
    addEntry: vi.fn(async (input) => {
      const { row, error } = Calc.buildEntry(input, rows);
      if (error) return { ok: false, error };
      Object.assign(row, { id: 'new' + rows.length, created_at: new Date().toISOString() });
      rows.push(row);
      return { ok: true, row };
    }),
    updateEntry: vi.fn(async (date, id, input) => {
      const i = rows.findIndex((r) => r.id === id && r.date === date);
      if (i < 0) return { ok: false, error: 'Entry not found.' };
      if (input.date !== date) return { ok: false, error: 'The date of a saved entry cannot be changed.' };
      const { row, error } = Calc.buildEntry(input, rows, id);
      if (error) return { ok: false, error };
      rows[i] = { ...row, id, created_at: rows[i].created_at, updated_at: new Date().toISOString() };
      return { ok: true, row: rows[i] };
    }),
    deleteEntry: vi.fn(async (date, id) => { rows = rows.filter((r) => r.id !== id); return { ok: true }; }),
    status: vi.fn(async () => ({ state: 'ready', name: 'data' })),
    resume: vi.fn(async () => ({ ok: true })),
    openFolder: vi.fn(async () => ({ ok: true, dataDir: 'new', copied: 2 })),
    undo: vi.fn(async () => ({ ok: true, label: null })),
    listBackups: vi.fn(async () => ({ ok: true, backups: [] })),
    readLog: vi.fn(async () => ({ ok: true, log: [] })),
    restoreBackup: vi.fn(async () => ({ ok: true })),
  };
  return api;
}

const seed = [
  { date: today, type: 'WHEAT_IN', bags: '10', weight_kg: '500', rate_per_kg: '25', amount: '12500', party: 'Supplier A' },
  { date: today, type: 'PRODUCTION', bags: '4', weight_kg: '200', atta_kg: '150', chokar_kg: '30', maida_kg: '0', suji_kg: '0', dalia_kg: '0' },
  { date: today, type: 'SOLD', product: 'Atta', weight_kg: '20', rate_per_kg: '35', amount: '700' },
];

let errors;
beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a.map(String).join(' ')); });
});
afterEach(() => {
  vi.restoreAllMocks();
  // Toasts live in a module-level store: clear them so one test's toasts do not fill the next one's queue.
  notifications.clean();
  notifications.cleanQueue();
});

async function start(rows = seed) {
  window.api = fakeApi(rows);
  const user = userEvent.setup();
  render(<Root />);
  await waitFor(() => expect(window.api.load).toHaveBeenCalled());
  await screen.findByText('Bags in hand: 4', {}, { timeout: 3000 }).catch(() => {});
  return user;
}
const grid = () => screen.getAllByTestId('entries-grid')[0];
const form = (name) => screen.getByRole('form', { name });
// One cell of the table: AG Grid marks rows with row-id and cells with col-id.
const dayCell = (date, col) => grid().querySelector(`[row-id="d${date}"] [col-id="${col}"]`).textContent;
const totalCell = (col) => grid().querySelector(`.ag-row-pinned [col-id="${col}"]`).textContent;
const headers = () => [...grid().querySelectorAll('.ag-header-cell-text, .ag-header-group-text')].map((e) => e.textContent);
const view = (user, name) => user.click(screen.getByRole('radio', { name }));
async function openDay(user, date) {
  await user.click(await screen.findByRole('button', { name: `View ${date}` }, { timeout: 3000 }));
  return within(await screen.findByTestId('day-drawer'));
}
// D-045: only the indigo/gray scheme plus red/yellow/green for meaning, nowhere in the page.
// (Mantine's own <style> tag defines every palette colour, so look at classes and inline styles.)
function expectNoStrayColours() {
  const used = [...document.body.querySelectorAll('*')].filter((el) => el.tagName !== 'STYLE')
    .flatMap((el) => [el.getAttribute('class'), el.getAttribute('style')]).filter(Boolean).join(' ');
  expect(used).toContain('indigo');
  expect(used).not.toMatch(/orange|teal|grape|cyan/);
}

describe('Mill Management Software screens', () => {
  it('shows Today cards and vertical entry tabs; By day groups today; old SOLD rows hidden but noted', async () => {
    await start();
    await waitFor(() => expect(screen.getByTestId('card-wheat-bought').textContent).toContain('10 bags'));
    expect(screen.getByTestId('card-wheat-bought').textContent).toContain('₹12,500');
    expect(screen.getByTestId('card-processed').textContent).toContain('4 bags');
    expect(screen.getByTestId('card-products').textContent).toContain('180 kg');
    expect(screen.getByTestId('card-wastage').textContent).toContain('20 kg');
    expect(screen.getByTestId('card-bags').textContent).toContain('4');
    expect(screen.getByTestId('card-stock').textContent).toContain('6 bags');
    expect(screen.getByTestId('card-stock').textContent).toContain('300 kg');
    // D-042: the entry tabs are stacked on the left.
    expect(screen.getByRole('tablist', { name: 'New entry' }).getAttribute('aria-orientation')).toBe('vertical');
    // D-043: By day is the default view, one row for today with every group filled the same way.
    expect(grid().dataset.view).toBe('day');
    await waitFor(() => expect(grid().dataset.rowCount).toBe('1'));
    expect(screen.getByTestId('grid-count').textContent).toBe('Showing 1 of 1 days');
    for (const g of ['Wheat bought', 'Production', 'Empty bags']) expect(headers()).toContain(g);
    await waitFor(() => expect(dayCell(today, 'wheat_amount')).toBe('₹12,500'));
    expect(dayCell(today, 'wheat_bags')).toBe('10');
    expect(dayCell(today, 'wheat_kg')).toBe('500');
    expect(dayCell(today, 'prod_bags')).toBe('4');
    expect(dayCell(today, 'atta_kg')).toBe('150');
    expect(dayCell(today, 'chokar_kg')).toBe('30');
    expect(dayCell(today, 'maida_kg')).toBe('–');
    expect(dayCell(today, 'products_kg')).toBe('180');
    expect(dayCell(today, 'wastage_kg')).toBe('20');
    expect(dayCell(today, 'bags_sold')).toBe('–');
    expect(dayCell(today, 'bags_discarded')).toBe('–');
    // The SOLD row is in no sum (atta stays 150), and a note says it is hidden.
    expect(totalCell('atta_kg')).toBe('150');
    expect(totalCell('wheat_amount')).toBe('₹12,500');
    expect(screen.getByTestId('old-note').textContent).toBe('1 old entry hidden · Show');
    // D-044: no column filters and no column menus; sorting stays.
    expect(grid().querySelector('.ag-floating-filter, .ag-header-cell-menu-button, .ag-header-cell-filter-button')).toBeNull();
    expect(errors).toEqual([]);
  });

  it('one colour scheme (D-045): indigo primary, no orange/teal/grape/cyan anywhere', async () => {
    const user = await start([...seed, { date: today, type: 'EMPTY_BAGS_SOLD', bags: '2', amount: '12' }]);
    await waitFor(() => expect(grid().dataset.rowCount).toBe('1'));
    const save = within(form('Wheat bought')).getByRole('button', { name: /save wheat bought/i });
    expect(save.getAttribute('style')).toContain('indigo-7');
    expectNoStrayColours();
    for (const tab of [/production/i, /empty bags/i]) { await user.click(screen.getByRole('tab', { name: tab })); expectNoStrayColours(); }
    for (const v of ['Wheat bought', 'Production', 'Empty bags']) { await view(user, v); expectNoStrayColours(); }
    await view(user, 'By day');
    await openDay(user, today);
    expectNoStrayColours();
    await user.click(screen.getByRole('tab', { name: 'History' }));
    await screen.findByText('Month summary');
    expectNoStrayColours();
    expect(errors).toEqual([]);
  });

  it('wheat bought: validates inline, saves, toasts, clears and updates the table', async () => {
    const user = await start();
    const f = form('Wheat bought');
    await user.click(within(f).getByRole('button', { name: /save wheat bought/i }));
    expect(await within(f).findByText('Bags is required.')).toBeTruthy();
    expect(within(f).getByText('Weight (kg) is required.')).toBeTruthy();
    expect(window.api.addEntry).not.toHaveBeenCalled();

    await user.type(within(f).getByLabelText(/^Bags/), '0');
    expect(await within(f).findByText('Bags must be more than 0.')).toBeTruthy();
    await user.clear(within(f).getByLabelText(/^Bags/));
    await user.type(within(f).getByLabelText(/^Bags/), '12');
    await user.type(within(f).getByLabelText(/^Weight/), '600');
    // Total price instead of rate: the rate is worked out.
    await user.click(within(f).getByText('Total price'));
    await user.type(within(f).getByLabelText('Total price (₹)'), '15300');
    expect(within(f).getByTestId('price-worked').textContent).toContain('₹25.5 per kg');
    // Enter moves to the next field (Supplier).
    await user.type(within(f).getByLabelText(/^Supplier/), 'Supplier B{Enter}');
    expect(document.activeElement).toBe(within(f).getByLabelText(/^Note/));
    await user.click(within(f).getByRole('button', { name: /save wheat bought/i }));

    await waitFor(() => expect(window.api.addEntry).toHaveBeenCalledTimes(1));
    const input = window.api.addEntry.mock.calls[0][0];
    expect(input).toMatchObject({ type: 'WHEAT_IN', date: today, bags: 12, weight_kg: 600, price_by: 'total', amount: 15300, party: 'Supplier B' });
    expect(await screen.findByText('Saved')).toBeTruthy();
    // Still one day; its wheat numbers now hold both entries.
    await waitFor(() => expect(dayCell(today, 'wheat_bags')).toBe('22'));
    expect(dayCell(today, 'wheat_amount')).toBe('₹27,800');
    expect(within(f).getByLabelText(/^Bags/).value).toBe('');
    expect(within(f).getByLabelText(/^Supplier/).value).toBe('');
    expect(screen.getByTestId('card-wheat-bought').textContent).toContain('22 bags');
    expect(errors).toEqual([]);
  });

  it('a failed save keeps the entry in the form and Try again saves it', async () => {
    const user = await start();
    const real = window.api.addEntry.getMockImplementation();
    window.api.addEntry.mockImplementationOnce(async () => ({ ok: false, error: 'Could not save: the CSV file is open in another program (for example Excel).' }));
    const f = form('Wheat bought');
    await user.type(within(f).getByLabelText(/^Bags/), '3');
    await user.type(within(f).getByLabelText(/^Weight/), '150');
    await user.type(within(f).getByLabelText('Rate (₹ per kg)'), '25');
    await user.click(within(f).getByRole('button', { name: /save wheat bought/i }));
    expect(await screen.findByText('Not saved')).toBeTruthy();
    expect(within(f).getByLabelText(/^Bags/).value).toBe('3');
    window.api.addEntry.mockImplementation(real);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(window.api.addEntry).toHaveBeenCalledTimes(2);
    expect(window.api.addEntry.mock.calls[1][0]).toEqual(window.api.addEntry.mock.calls[0][0]);
    expect(errors).toEqual([]);
  });

  it('start screen: Open folder on first visit, Continue on the next', async () => {
    window.api = fakeApi(seed);
    window.api.status.mockResolvedValueOnce({ state: 'none' }).mockResolvedValueOnce({ state: 'ready', name: 'data' });
    const user = userEvent.setup();
    const { unmount } = render(<Root />);
    await user.click(await screen.findByRole('button', { name: 'Open folder' }));
    expect(window.api.openFolder).toHaveBeenCalled();
    expect(await screen.findByText('Bags in hand: 4', {}, { timeout: 3000 })).toBeTruthy();
    unmount();
    window.api.status.mockResolvedValueOnce({ state: 'prompt', name: 'Mill data' }).mockResolvedValueOnce({ state: 'ready', name: 'Mill data' });
    render(<Root />);
    await user.click(await screen.findByRole('button', { name: 'Continue with Mill data' }));
    expect(window.api.resume).toHaveBeenCalled();
    expect(await screen.findByRole('tab', { name: 'Entries' })).toBeTruthy();
    expect(errors).toEqual([]);
  });

  it('production: live totals, products over processed blocks, stock warning does not', async () => {
    const user = await start();
    await user.click(screen.getByRole('tab', { name: /production/i }));
    const f = form('Production');
    await user.type(within(f).getByLabelText(/Wheat processed \(bags\)/), '8');
    await user.type(within(f).getByLabelText(/Wheat processed \(kg\)/), '400');
    await user.type(within(f).getByLabelText('Atta'), '350');
    await user.type(within(f).getByLabelText('Chokar'), '60');
    expect(within(f).getByTestId('live-products').textContent).toContain('410 kg');
    expect(within(f).getByTestId('live-wastage').textContent).toContain('-10 kg');
    // Stock in hand is 6 bags / 300 kg: warned, not blocked.
    expect(within(f).getByText(/Only 6 bags of wheat in stock/)).toBeTruthy();
    await user.click(within(f).getByRole('button', { name: /save production/i }));
    expect(await within(f).findByText(/Products total \(410 kg\) is more than the wheat processed \(400 kg\)/)).toBeTruthy();
    expect(window.api.addEntry).not.toHaveBeenCalled();

    await user.clear(within(f).getByLabelText('Atta'));
    await user.type(within(f).getByLabelText('Atta'), '320');
    expect(within(f).getByTestId('live-yield').textContent).toContain('95%');
    await user.click(within(f).getByRole('button', { name: /save production/i }));
    await waitFor(() => expect(window.api.addEntry).toHaveBeenCalledTimes(1));
    expect(window.api.addEntry.mock.calls[0][0]).toMatchObject({ type: 'PRODUCTION', bags: 8, weight_kg: 400, atta_kg: 320, chokar_kg: 60 });
    await waitFor(() => expect(dayCell(today, 'prod_bags')).toBe('12'));
    expect(dayCell(today, 'atta_kg')).toBe('470');
    expect(errors).toEqual([]);
  });

  it('empty bags: shows bags in hand, refuses more than in hand, sells and discards', async () => {
    const user = await start();
    await user.click(screen.getByRole('tab', { name: /empty bags/i }));
    expect((await screen.findByTestId('bags-in-hand')).textContent).toBe('Bags in hand: 4');
    let f = form('Sell bags');
    await user.type(within(f).getByLabelText(/^Bags sold/), '5');
    await user.type(within(f).getByLabelText('Rate (₹ per bag)'), '6');
    await user.click(within(f).getByRole('button', { name: /save bags sold/i }));
    expect(await within(f).findByText('Only 4 empty bags in hand.')).toBeTruthy();
    await user.clear(within(f).getByLabelText(/^Bags sold/));
    await user.type(within(f).getByLabelText(/^Bags sold/), '3');
    await user.click(within(f).getByRole('button', { name: /save bags sold/i }));
    await waitFor(() => expect(screen.getByTestId('bags-in-hand').textContent).toBe('Bags in hand: 1'));
    expect(window.api.addEntry.mock.calls[0][0]).toMatchObject({ type: 'EMPTY_BAGS_SOLD', bags: 3, rate_per_bag: 6 });

    await user.click(screen.getByText('Discard / lost'));
    f = form('Discard bags');
    await user.type(within(f).getByLabelText(/^Bags discarded/), '1');
    await user.type(within(f).getByLabelText(/^Reason/), 'torn');
    await user.click(within(f).getByRole('button', { name: /save bags discarded/i }));
    await waitFor(() => expect(screen.getByTestId('bags-in-hand').textContent).toBe('Bags in hand: 0'));
    expect(window.api.addEntry.mock.calls[1][0]).toMatchObject({ type: 'EMPTY_BAGS_DISCARDED', bags: 1, note: 'torn' });
    await waitFor(() => expect(dayCell(today, 'bags_sold')).toBe('3'));
    expect(dayCell(today, 'bags_sold_amount')).toBe('₹18');
    expect(dayCell(today, 'bags_discarded')).toBe('1');
    // With none in hand, both actions are off and say why.
    expect(screen.getByText('No empty bags in hand')).toBeTruthy();
    expect(within(form('Discard bags')).getByRole('button', { name: /save bags discarded/i }).disabled).toBe(true);
    await user.click(screen.getByText('Sell bags'));
    expect(within(form('Sell bags')).getByRole('button', { name: /save bags sold/i }).disabled).toBe(true);
    expect(errors).toEqual([]);
  });

  it('day drawer: shows the day by type, old entries too; delete asks first, then removes the entry', async () => {
    const user = await start();
    const d = await openDay(user, today);
    expect(within(d.getByTestId('day-wheat')).getByText('Supplier A')).toBeTruthy();
    expect(within(d.getByTestId('day-production')).getByText('180')).toBeTruthy(); // total products kg
    expect(within(d.getByTestId('day-bags')).getByText('Nothing entered.')).toBeTruthy();
    expect(within(d.getByTestId('day-old')).getByText('Product sold (hidden): Atta')).toBeTruthy();
    // Wheat, production and the old row can be deleted; the old row cannot be edited.
    expect(d.getAllByRole('button', { name: 'Delete entry' }).length).toBe(3);
    expect(d.getAllByRole('button', { name: 'Edit entry' }).length).toBe(2);
    await user.click(within(d.getByTestId('day-wheat')).getByRole('button', { name: 'Delete entry' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(window.api.deleteEntry).toHaveBeenCalledTimes(1));
    expect(window.api.deleteEntry.mock.calls[0]).toEqual([today, 'seed0']);
    await waitFor(() => expect(within(screen.getByTestId('day-wheat')).getByText('Nothing entered.')).toBeTruthy());
    await waitFor(() => expect(dayCell(today, 'wheat_bags')).toBe('–'));
    expect(errors).toEqual([]);
  });

  it('old entries: the note opens them, and they can be deleted', async () => {
    const user = await start();
    await user.click(await screen.findByTestId('old-note'));
    const d = within(await screen.findByTestId('day-drawer'));
    expect(d.getByText('Product sold (hidden): Atta')).toBeTruthy();
    expect(d.queryByTestId('day-wheat')).toBeNull();
    await user.click(d.getByRole('button', { name: 'Delete entry' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(window.api.deleteEntry.mock.calls[0]).toEqual([today, 'seed2']));
    await waitFor(() => expect(screen.queryByTestId('old-note')).toBeNull());
    expect(errors).toEqual([]);
  });

  it('edit from the day drawer: prefills the form with the date locked, Save updates the table', async () => {
    const user = await start();
    const d = await openDay(user, today);
    await user.click(within(d.getByTestId('day-wheat')).getByRole('button', { name: 'Edit entry' }));
    expect((await screen.findByTestId('editing-banner')).textContent).toContain(`Editing entry from ${today}`);
    await waitFor(() => expect(screen.queryByTestId('day-drawer')).toBeNull());
    const f = form('Wheat bought');
    expect(within(f).getByLabelText(/^Date/).value).toBe(today);
    expect(within(f).getByLabelText(/^Date/).disabled).toBe(true);
    expect(within(f).getByLabelText(/^Bags/).value).toBe('10');
    expect(within(f).getByLabelText(/^Weight/).value).toBe('500');
    expect(within(f).getByLabelText('Rate (₹ per kg)').value).toBe('25');
    expect(within(f).getByLabelText(/^Supplier/).value).toBe('Supplier A');
    // The other entry tabs are off while editing.
    expect(screen.getByRole('tab', { name: /production/i }).disabled).toBe(true);
    expect(screen.getByRole('tab', { name: /empty bags/i }).disabled).toBe(true);

    await user.clear(within(f).getByLabelText(/^Bags/));
    await user.type(within(f).getByLabelText(/^Bags/), '12');
    await user.click(within(f).getByRole('button', { name: 'Save changes' }));
    // Before saving, the edit shows what will change and asks.
    const changes = await screen.findByTestId('change-list');
    expect(changes.textContent).toContain('Bags');
    expect(changes.textContent).toContain('10');
    expect(changes.textContent).toContain('12');
    expect(window.api.updateEntry).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, save changes' }));
    await waitFor(() => expect(window.api.updateEntry).toHaveBeenCalledTimes(1));
    const [date, id, input] = window.api.updateEntry.mock.calls[0];
    expect([date, id]).toEqual([today, 'seed0']);
    expect(input).toMatchObject({ type: 'WHEAT_IN', date: today, bags: 12, weight_kg: '500', rate_per_kg: '25', party: 'Supplier A' });
    expect(window.api.addEntry).not.toHaveBeenCalled();
    expect(await screen.findByText('Changes saved')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('card-wheat-bought').textContent).toContain('12 bags'));
    await waitFor(() => expect(dayCell(today, 'wheat_bags')).toBe('12'));
    expect(screen.queryByTestId('editing-banner')).toBeNull();
    expect(within(form('Wheat bought')).getByLabelText(/^Bags/).value).toBe('');
    expect(errors).toEqual([]);
  });

  it('edit from the Production view: Cancel leaves the entry as it was and puts back an empty form', async () => {
    const user = await start();
    await view(user, 'Production');
    await waitFor(() => expect(grid().dataset.view).toBe('PRODUCTION'));
    const edits = await screen.findAllByRole('button', { name: 'Edit entry' }, { timeout: 3000 });
    expect(edits.length).toBe(1);
    await user.click(edits[0]);
    await screen.findByTestId('editing-banner');
    let f = form('Production');
    expect(within(f).getByLabelText(/Wheat processed \(bags\)/).value).toBe('4');
    expect(within(f).getByLabelText('Atta').value).toBe('150');
    expect(within(f).getByLabelText('Maida').value).toBe('');
    // Stock leaves this entry out: 10 bags bought, nothing else processed.
    expect(within(f).getByText(/Wheat in stock \(not counting this entry\): 10 bags/)).toBeTruthy();
    await user.clear(within(f).getByLabelText(/Wheat processed \(bags\)/));
    await user.type(within(f).getByLabelText(/Wheat processed \(bags\)/), '9');
    await user.click(within(screen.getByTestId('editing-banner')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByTestId('editing-banner')).toBeNull());
    f = form('Production');
    expect(within(f).getByLabelText(/Wheat processed \(bags\)/).value).toBe('');
    expect(within(f).getByLabelText(/^Date/).disabled).toBe(false);
    expect(window.api.updateEntry).not.toHaveBeenCalled();
    expect(screen.getByTestId('card-processed').textContent).toContain('4 bags');
    expect(errors).toEqual([]);
  });

  it('edit a sale from the Empty bags view: its own bags count back in (sold 3, 1 in hand: up to 4)', async () => {
    const user = await start([...seed, { date: today, type: 'EMPTY_BAGS_SOLD', bags: '3', amount: '18', party: 'Buyer A' }]);
    await view(user, 'Empty bags');
    const edits = await screen.findAllByRole('button', { name: 'Edit entry' }, { timeout: 3000 });
    expect(edits.length).toBe(1);
    await user.click(edits[0]);
    expect((await screen.findByTestId('bags-in-hand')).textContent).toBe('Bags in hand: 1');
    expect(screen.getByTestId('bags-usable').textContent).toContain('up to 4');
    const f = form('Sell bags');
    expect(within(f).getByLabelText('Rate (₹ per bag)').value).toBe('6');
    await user.clear(within(f).getByLabelText(/^Bags sold/));
    await user.type(within(f).getByLabelText(/^Bags sold/), '5');
    await user.click(within(f).getByRole('button', { name: 'Save changes' }));
    expect(await within(f).findByText('Only 4 empty bags in hand.')).toBeTruthy();
    await user.clear(within(f).getByLabelText(/^Bags sold/));
    await user.type(within(f).getByLabelText(/^Bags sold/), '4');
    await user.click(within(f).getByRole('button', { name: 'Save changes' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, save changes' }));
    await waitFor(() => expect(screen.getByTestId('bags-in-hand').textContent).toBe('Bags in hand: 0'));
    expect(window.api.updateEntry.mock.calls[0][2]).toMatchObject({ type: 'EMPTY_BAGS_SOLD', bags: 4, rate_per_bag: '6' });
    expect(errors).toEqual([]);
  });

  it('views and filters: each type view has only its columns; the date picker narrows; Clear filters clears the date', async () => {
    const earlier = Calc.prevMonth(Calc.monthOf(today)) + '-15';
    const user = await start([...seed,
      { date: earlier, type: 'WHEAT_IN', bags: '5', weight_kg: '250', rate_per_kg: '25', amount: '6250' },
      { date: earlier, type: 'EMPTY_BAGS_DISCARDED', bags: '1', note: 'torn' }]);
    await waitFor(() => expect(grid().dataset.rowCount).toBe('2'));
    expect(screen.getByTestId('grid-count').textContent).toBe('Showing 2 of 2 days');
    expect(screen.queryByRole('combobox', { name: 'Entry type' })).toBeNull(); // the switch replaced the dropdown
    expect(screen.getByRole('radiogroup', { name: 'Entry type' })).toBeTruthy();

    await view(user, 'Wheat bought');
    await waitFor(() => expect(grid().dataset.view).toBe('WHEAT_IN'));
    expect(grid().dataset.rowCount).toBe('2');
    expect(screen.getByTestId('grid-count').textContent).toBe('Showing 2 of 2 entries');
    expect(headers()).toEqual(expect.arrayContaining(['Date', 'Bags', 'Kg', 'Rate ₹/kg', 'Amount ₹', 'Supplier', 'Note']));
    for (const h of ['Atta kg', 'Wastage kg', 'Buyer', 'Action', 'Production']) expect(headers()).not.toContain(h);

    await view(user, 'Production');
    await waitFor(() => expect(grid().dataset.view).toBe('PRODUCTION'));
    expect(grid().dataset.rowCount).toBe('1');
    expect(headers()).toEqual(expect.arrayContaining(['Wheat bags', 'Wheat kg', ...Calc.PRODUCTS.map((p) => p + ' kg'), 'Total products kg', 'Wastage kg', 'Yield %', 'Note']));
    for (const h of ['Supplier', 'Buyer', 'Rate ₹/kg', 'Amount ₹']) expect(headers()).not.toContain(h);

    await view(user, 'Empty bags');
    await waitFor(() => expect(grid().dataset.view).toBe('BAGS'));
    expect(grid().dataset.rowCount).toBe('1');
    expect(headers()).toEqual(expect.arrayContaining(['Action', 'Bags', 'Rate ₹/bag', 'Amount ₹', 'Buyer', 'Reason / note']));
    for (const h of ['Atta kg', 'Supplier', 'Kg']) expect(headers()).not.toContain(h);
    expect(within(grid()).getAllByText('Discarded').length).toBeGreaterThan(0);

    // One day: today. Back to Wheat bought: 1 of 2.
    await view(user, 'Wheat bought');
    await user.click(screen.getByRole('button', { name: /Date \(one day or a range\)/ }));
    const [y, m, d] = today.split('-').map(Number);
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    // One day = click it twice (from that day to that day). Mantine's popover transition does not
    // finish in jsdom, so the second time the day counts as hidden.
    const day = `${d} ${months[m - 1]} ${y}`;
    await user.click(await screen.findByRole('button', { name: day, hidden: true }, { timeout: 3000 }));
    await user.click(screen.getByRole('button', { name: day, hidden: true }));
    await waitFor(() => expect(grid().dataset.rowCount).toBe('1'));
    expect(screen.getByTestId('grid-count').textContent).toBe('Showing 1 of 2 entries');
    // The date stays when the view changes.
    await view(user, 'By day');
    await waitFor(() => expect(screen.getByTestId('grid-count').textContent).toBe('Showing 1 of 2 days'));
    expect(totalCell('wheat_amount')).toBe('₹12,500');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(grid().dataset.rowCount).toBe('2'));
    expect(screen.getByTestId('grid-count').textContent).toBe('Showing 2 of 2 days');
    expect(grid().dataset.view).toBe('day'); // Clear filters only clears the date
    expect(totalCell('wheat_amount')).toBe('₹18,750');
    expect(screen.getByRole('button', { name: 'Clear filters' }).disabled).toBe(true);
    expect(errors).toEqual([]);
  }, 20000);

  it('History and Settings pages', async () => {
    const user = await start();
    await user.click(screen.getByRole('tab', { name: 'History' }));
    expect(await screen.findByText('Month summary')).toBeTruthy();
    await waitFor(() => expect(grid().dataset.rowCount).toBe('1'));
    expect(grid().dataset.view).toBe('day');
    // Edit from History's day drawer opens the entry's form on the Entries page.
    const d = await openDay(user, today);
    await user.click(within(d.getByTestId('day-wheat')).getByRole('button', { name: 'Edit entry' }));
    expect((await screen.findByTestId('editing-banner')).textContent).toContain(`Editing entry from ${today}`);
    expect(screen.getByRole('tab', { name: 'Entries' }).getAttribute('aria-selected')).toBe('true');
    expect(within(form('Wheat bought')).getByLabelText(/^Bags/).value).toBe('10');
    await user.click(screen.getByRole('tab', { name: 'History' }));
    await screen.findByText('Month summary');
    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    expect((await screen.findByTestId('data-dir')).textContent).toBe('data');
    expect(await screen.findByText(/No backups yet/)).toBeTruthy();
    expect(screen.getByText('No changes yet.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /change folder/i }));
    expect(await screen.findByText(/Now using the folder "new"/)).toBeTruthy();
    expect(errors).toEqual([]);
  });
});
