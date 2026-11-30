import { expect, loggedOut, test } from '../src/fixtures';

/*
 * Visual regression: each screenshot is compared with a saved "baseline" picture, pixel by pixel.
 * It catches what the other tests can't: a stylesheet that didn't load, text overlapping a button,
 * a layout that collapsed.
 *
 * - Baselines are made in CI on Linux (workflow "Update visual baselines"), never on a Mac: fonts
 *   render slightly differently per OS, so Mac pictures would fail on every CI run. That's why these
 *   tests only run where VISUAL=1 is set (CI) and on Linux.
 * - The bank's seed data is generated relative to today, so balances, dates, transactions and even
 *   IBANs change from day to day (the IBANs are a NovaBank seed bug, see LEARN Part 2c). Those parts are
 *   masked (painted over) and the test compares the layout around them.
 * - Chromium only: one browser is enough for layout, and it halves the pictures to review.
 */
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

  test.describe('as Lina (no test moves her money)', () => {
    test.use({ customer: 'lina' });

    test('accounts dashboard', async ({ accountsPage, page }) => {
      await accountsPage.open();
      await expect(accountsPage.totalAmount).toBeVisible();
      await expect(page).toHaveScreenshot('accounts.png', {
        fullPage: true,
        mask: [page.getByTestId('account-balance'), page.getByTestId('account-iban'), accountsPage.totalAmount],
      });
    });

    test('statement with filters', async ({ statementPage, api, page }) => {
      const premier = (await api.accounts()).find((a) => a.type === 'PREMIER');
      expect(premier, 'Lina has a Premier account in the seed').toBeDefined();
      await statementPage.open(premier!.id, '?direction=DEBIT');
      await expect(statementPage.rows.first()).toBeVisible();
      await expect(page).toHaveScreenshot('statement.png', {
        fullPage: true,
        mask: [
          statementPage.rows,
          statementPage.balance,
          statementPage.count,
          statementPage.pageInfo,
          page.getByTestId('statement-iban'),
        ],
      });
    });
  });
});
