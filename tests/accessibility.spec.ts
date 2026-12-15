import { a11yIssues } from '../src/a11y/scan';
import { uniquePayee } from '../src/data/iban';
import { expect, loggedOut, test } from '../src/fixtures';

/*
 * axe-core scan of every screen, WCAG 2.1 AA, in the states a customer actually sees: empty forms,
 * forms showing their errors, the transfer review step and the one-time-code panel. axe finds
 * about a third of real accessibility problems (contrast, labels, roles, names); the rest needs a
 * person with a screen reader. A zero here means "no automatic failures", not "accessible".
 */
test.describe('Accessibility (WCAG 2.1 AA, axe-core)', () => {
  test.describe('logged out', () => {
    test.use(loggedOut);

    test('login page', async ({ loginPage, page }) => {
      await loginPage.open();
      await expect(loginPage.heading).toBeVisible();
      expect(await a11yIssues(page)).toEqual([]);
    });

    test('login page showing its field errors', async ({ loginPage, page }) => {
      await loginPage.open();
      await loginPage.submit.click();
      await expect(loginPage.emailError).toBeVisible();
      expect(await a11yIssues(page)).toEqual([]);
    });
  });

  test('accounts dashboard', async ({ accountsPage, page }) => {
    await accountsPage.open();
    await expect(accountsPage.totalAmount).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });

  test('statement with filters', async ({ statementPage, api, page }) => {
    const [account] = await api.accounts();
    await statementPage.open(account.id, '?direction=DEBIT');
    await expect(statementPage.rows.first()).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });

  test('beneficiaries list and add form', async ({ beneficiariesPage, page }) => {
    await beneficiariesPage.open();
    await expect(beneficiariesPage.heading).toBeVisible();
    await beneficiariesPage.openAddPanel(); // waits for the list, then opens the form
    expect(await a11yIssues(page)).toEqual([]);
  });

  test('beneficiaries form showing a bad IBAN', async ({ beneficiariesPage, page }) => {
    await beneficiariesPage.open();
    await beneficiariesPage.openAddPanel();
    await beneficiariesPage.addName.fill('Accessibility Check');
    await beneficiariesPage.addIban.fill('AE12');
    await beneficiariesPage.addSubmit.click();
    await expect(beneficiariesPage.ibanError).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });

  test.describe('as Aniket, who adds beneficiaries', () => {
    test.use({ customer: 'aniket' });

    test('one-time-code panel after a wrong code', async ({ beneficiariesPage, cleanupPayees, page }) => {
      const payee = uniquePayee('A11y Code');
      cleanupPayees.add(payee.name);
      await beneficiariesPage.open();
      await beneficiariesPage.add(payee.name, payee.iban);
      await expect(beneficiariesPage.otpPanel).toBeVisible();
      expect(await a11yIssues(page)).toEqual([]);

      await beneficiariesPage.enterCode('000000');
      await expect(beneficiariesPage.otpError).toBeVisible();
      expect(await a11yIssues(page)).toEqual([]);
    });
  });

  test('transfer form', async ({ transferPage, page }) => {
    await transferPage.open();
    await expect(transferPage.form).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });

  test('transfer form showing an amount error', async ({ transferPage, page }) => {
    await transferPage.open();
    await transferPage.fill({ from: 'Everyday', to: { account: 'Rainy day' }, amount: '0' });
    await transferPage.reviewButton.click();
    await expect(transferPage.amountError).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });

  test('transfer review step (nothing is sent)', async ({ transferPage, page }) => {
    await transferPage.open();
    await transferPage.review({ from: 'Everyday', to: { account: 'Rainy day' }, amount: '1' });
    await expect(transferPage.summary).toBeVisible();
    expect(await a11yIssues(page)).toEqual([]);
  });
});
