import { expect, loggedOut, test } from '../src/fixtures';

/*
 * Visual regression: each screenshot is compared with a saved "baseline" picture, pixel by pixel.
 * It catches what the other tests can't: a stylesheet that didn't load, text overlapping a button,
 * a layout that collapsed.
 *
 * - Baselines are made in CI on Linux (workflow "Update visual baselines"), never on a Mac: fonts
 *   render slightly differently per OS, so Mac pictures would fail on every CI run. That's why these
 *   tests only run where VISUAL=1 is set (CI) and on Linux.
 * - The bank's statements are generated relative to today, so balances, dates and transactions change
 *   from day to day. Balances are masked (painted over) and the test compares the layout around them.
 *   The statement gets fixed transactions instead: since NovaBank 1.5.0 it has one heading per day, so
 *   the page's height changes with the date and masks can't hide that (see LEARN Part 2c).
 *   IBANs are not masked: since NovaBank 1.2.1 they're the same on every day (see LEARN Part 2c).
 * - Chromium only: one browser is enough for layout, and it halves the pictures to review.
 */
const statementRows = [
  ['2026-12-03T14:05:00Z', 'CARD', 'Spinneys Dubai Marina', '184.50', '24815.50'],
  ['2026-12-03T05:30:00Z', 'ATM', 'ATM withdrawal', '500.00', '25000.00'],
  ['2026-12-01T10:15:00Z', 'BILL', 'DEWA bill', '612.25', '25500.00'],
].map(([created_at, category, description, amount, balance_after], i) => ({
  id: i + 1,
  reference: `VISUAL${i + 1}`,
  direction: 'DEBIT',
  category,
  amount,
  balance_after,
  description,
  counterparty: '',
  created_at,
}));

test.skip(process.env.VISUAL !== '1' || process.platform !== 'linux', 'visual baselines exist for Linux CI only');

test.describe('Visual', { tag: '@visual' }, () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.describe('logged out', () => {
    test.use(loggedOut);

    test('login page', async ({ loginPage, page }) => {
      await loginPage.open();
      await expect(loginPage.heading).toBeVisible();
      await expect(page).toHaveScreenshot('login.png', { fullPage: true });
    });
  });

  test.describe('as Snehal (no test moves her money)', () => {
    test.use({ customer: 'snehal' });

    test('accounts dashboard', async ({ accountsPage, page }) => {
      await accountsPage.open();
      await expect(accountsPage.totalAmount).toBeVisible();
      await expect(page).toHaveScreenshot('accounts.png', {
        fullPage: true,
        mask: [page.getByTestId('account-balance'), accountsPage.totalAmount],
      });
    });

    test('statement with filters', async ({ statementPage, api, page }) => {
      const premier = (await api.accounts()).find((a) => a.type === 'PREMIER');
      expect(premier, 'Snehal has a Premier account in the seed').toBeDefined();
      await page.route('**/api/accounts/*/transactions/**', (route) =>
        route.fulfill({ json: { count: statementRows.length, next: null, previous: null, results: statementRows } }),
      );
      await statementPage.open(premier!.id, '?direction=DEBIT');
      await expect(statementPage.rows).toHaveCount(statementRows.length);
      await expect(page).toHaveScreenshot('statement.png', {
        fullPage: true,
        mask: [statementPage.balance],
      });
    });
  });
});
