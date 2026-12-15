import { formatFils, parseShown, toFils } from '../src/data/money';
import { expect, test } from '../src/fixtures';

/*
 * Balance checks run as Snehal: no test sends money from her accounts, so her balances can't change
 * while another worker is running a transfer test in parallel.
 */
test.describe('Accounts dashboard', () => {
  test.use({ customer: 'snehal' });

  test('each account shows the balance the API holds, to the fils', async ({ accountsPage, api }) => {
    const accounts = await api.accounts();
    await accountsPage.open();

    await expect(accountsPage.accounts).toHaveCount(accounts.length);
    for (const account of accounts) {
      const row = accountsPage.account(account.id);
      await expect(row.balance).toHaveText(`${account.currency} ${formatFils(toFils(account.balance))}`);
      await expect(row.iban).toHaveText(account.iban_display);
    }
  });

  test('the total is the exact sum of the accounts', async ({ accountsPage, api }) => {
    const accounts = await api.accounts();
    const expected = accounts.reduce((sum, a) => sum + toFils(a.balance), 0n);
    await accountsPage.open();

    await expect(accountsPage.totalAmount).toBeVisible();
    // Compared as integers, not floats: an off-by-one-fils total must fail.
    expect(parseShown(await accountsPage.totalAmount.innerText())).toBe(expected);
  });

  test('a frozen account is marked, and only that one', async ({ accountsPage, api }) => {
    const accounts = await api.accounts();
    await accountsPage.open();

    // Split the data first, so the test itself has no if/else (lint: no-conditional-in-test).
    const frozenAccounts = accounts.filter((a) => a.status === 'FROZEN');
    const activeAccounts = accounts.filter((a) => a.status !== 'FROZEN');
    expect(frozenAccounts).toHaveLength(1);

    for (const account of frozenAccounts) {
      await expect(accountsPage.account(account.id).frozen).toHaveText('Frozen');
    }
    for (const account of activeAccounts) {
      await expect(accountsPage.account(account.id).frozen).toBeHidden();
    }
  });

  test('an account name opens its statement', async ({ accountsPage, statementPage, api, page }) => {
    const [account] = await api.accounts();
    await accountsPage.open();
    await accountsPage.account(account.id).name.click();

    await expect(page).toHaveURL(`/accounts/${account.id}`);
    await expect(statementPage.accountName).toHaveText(account.nickname);
    await expect(statementPage.balance).toHaveText(`AED ${formatFils(toFils(account.balance))}`);
  });
});

test.describe('A customer with one account', () => {
  test.use({ customer: 'aniket' });

  test('sees just that account', async ({ accountsPage }) => {
    await accountsPage.open();
    await expect(accountsPage.accounts).toHaveCount(1);
  });

  test('the total says "1 account", not "1 accounts"', async ({ accountsPage }) => {
    // Bug found by this suite (kept as test.fail() until NovaBank 1.2.0 fixed it).
    await accountsPage.open();
    const label = accountsPage.page.getByTestId('total-AED').locator('.muted');
    await expect(label).toHaveText('Total balance (1 account)');
  });
});
