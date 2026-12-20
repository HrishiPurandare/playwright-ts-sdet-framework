# LEARN: how to study this repo

This is the Playwright framework you'll be asked about most in SDET interviews. The goal is not to remember the code but to **explain every decision**: why a saved login, why personas, why the network is mocked in one test and not another, how you know the tests would catch a real bug.

Each part follows the same loop: key concepts → run it → read it in order → break it → explain it → quiz.

Before you start: the bank must be running (`docker compose up --build --wait` in `novabank`). Stop Ollama first (8 GB Mac).

---

# Part 1: retargeting the framework to NovaBank (Forge90 day 20)

Budget: two 2-hour sessions, plus the quiz (45 min).

## 1. Key concepts

**System under test vs test framework.** The bank lives in its own repo and runs in Docker. This repo only drives it. The suite doesn't start the bank (`webServer` was removed): the same tests can then run against a laptop, CI or a shared test environment, by changing `BASE_URL`.

**Projects and dependencies** (`playwright.config.ts`). Three projects:
- `setup` runs `tests/auth.setup.ts`: logs Priya, Aniket and Snehal in through the real login page and saves each browser's storage (localStorage tokens) to `.auth/<name>.json`.
- `chromium` and `firefox` depend on `setup`, so they always start after it.
- Firefox has `grepInvert: /@real-login/`: the 4 tests that call the real login endpoint run in Chromium only.

**Storage state.** Playwright can save a browser context's cookies and localStorage, and start a new context from that file. NovaBank keeps its JWTs in localStorage (`novabank.auth`), so a saved file *is* a logged-in customer. Every test then starts logged in, without typing a password.

Why it matters here: the bank allows **10 logins a minute** (`AUTH_THROTTLE_RATE`). Logging in per test would hit `429 Too Many Requests` within seconds. Per run: 3 setup logins plus 4 real-login tests = 7.

**The `customer` option fixture** (`src/fixtures/index.ts`). `test.use({ customer: 'aniket' })` at the top of a file or `describe` picks the saved login *and* the API token. `storageState` is overridden to read from `customer`. That's the "roles" pattern, done as personas:

| Persona | Why | Used by |
|---|---|---|
| Priya | two active accounts | transfers between own accounts |
| Aniket | one account | adding beneficiaries; "no other account" |
| Snehal | three accounts, one frozen; **nobody moves her money** | balance and statement checks |

Splitting work by persona is what makes parallel runs safe: two workers never fight over the same data.

**API for setup, browser for the check.** `NovaBankApi` reads the access token out of the saved login (`accessTokenFor`) instead of logging in again. Tests use it to *arrange* data (a confirmed beneficiary) and to *verify* the result exactly (one debit, one credit). The step the test is about always goes through the UI.

**Fixtures with teardown.** `confirmedPayee` creates a beneficiary through the API, reads the code from Mailpit, confirms it, hands it to the test, and deletes it afterwards, pass or fail. `cleanupPayees` does the same for beneficiaries a test adds through the UI (by name). The bank allows 100 beneficiaries per customer; without cleanup, local runs would hit that cap.

**Reading the real email.** `otpFor` (`src/api/mailpit.ts`) polls Mailpit's API with `expect.poll` until the code email arrives. That proves the whole chain: the bank made a code, sent it over SMTP, and the code in the email is the one it accepts. A test that reads the code from the database proves much less.

**Locators.** Page objects use, in order of preference:
1. `getByLabel` / `getByRole` for form fields and buttons, as a screen reader would find them. If the `<label for>` breaks, the test breaks: a free accessibility check.
2. `getByTestId` (`data-testid`) for things with no good accessible name: amounts, status badges, rows.

Two traps found while writing them: `getByLabel('Beneficiary')` also matched the "A beneficiary" radio (labels match by substring), so it's `{ exact: true }`; the statement's "To" date field needed `exact` too.

**Waiting.** No `waitForTimeout` anywhere. Web-first assertions (`await expect(locator).toHaveText(...)`) retry until they pass or time out. The first run had one test that read `<option>`s straight away and found an empty list: the dropdown fills in after the page's API calls. Fix: `await expect(option).toHaveCount(1)` before using it (`selectByLabelStart` in `transfer-page.ts`).

**Network mocking, only where reality can't be arranged.**
- *Lost reply* (`transfer.spec.ts`): `route.fetch()` sends the request to the real bank (the money moves), then `route.abort('connectionreset')` throws the answer away. The app shows "can't tell whether this went through"; Try again reuses the same `Idempotency-Key`; the bank replays the first result. The test checks both keys match and the API shows **one** debit. This is the most important test in the suite.
- *Clear refusal*: `route.fulfill` with a 400 and a business code. The next attempt must use a **new** key.
- *Expired session*: every `/api/**` call answers 401. Mocked on purpose: refresh tokens rotate, and a real refresh would blacklist the token every other test shares.

**Money as integers.** `src/data/money.ts` turns `"18,240.15"` into `1824015n` (fils, BigInt). The dashboard total and the running-balance chain are compared exactly. With floats, `0.1 + 0.2` is `0.30000000000000004` and a test that rounds can hide the bug it's hunting.

**Known bugs as `test.fail()`.** Two tests described the *right* behaviour and were marked `test.fail(true, reason)`. They pass while the bug exists, and fail the day it's fixed, which tells you to remove the marker. Better than `test.skip` (silently never runs) or a red build everyone learns to ignore. That's exactly what happened: NovaBank 1.2.0 fixed both bugs, both tests went red in both browsers, and the markers were removed. One catch: the session bug was a race that showed up only ~15 runs in 16, so its `test.fail()` occasionally went red with no fix at all. A `test.fail()` on a timing bug is itself flaky; fix the bug soon.

**Preconditions out loud.** The limit test needs an account with more than AED 10,000.01, or the bank answers "insufficient funds" first and the test passes or fails for the wrong reason. It picks the richest account and asserts the precondition with a message. The bank's own smoke test had exactly this hidden assumption (found today, fixed in novabank).

## 2. Run it

```bash
npm ci && npx playwright install chromium firefox
npx playwright test                              # everything, both browsers
npx playwright test --project=setup --project=chromium tests/transfer.spec.ts
npx playwright test -g "answer was lost" --headed --workers=1
npx playwright show-report                       # then open a test, look at its steps
npx playwright test --repeat-each=3 --grep-invert @real-login   # flakiness check
```

Open a trace: run a test, make it fail (see Break it), then `npx playwright show-trace test-results/<folder>/trace.zip`. Find the network tab, the DOM snapshot before and after each step, and the console.

## 3. Read it in this order

1. `playwright.config.ts`: projects, dependencies, `grepInvert`, `timezoneId`.
2. `src/data/customers.ts`, then `tests/auth.setup.ts`: how a login becomes a file.
3. `src/fixtures/index.ts`: `customer`, `storageState`, `api`, `confirmedPayee`, `cleanupPayees`.
4. `src/api/novabank-api.ts` and `src/api/mailpit.ts`.
5. `src/pages/transfer-page.ts` (the most complex page object), then the others.
6. `tests/transfer.spec.ts`: read "the money moved but the answer was lost" line by line.
7. `tests/statement.spec.ts`: the running-balance test.
8. `tests/login.spec.ts`: the two `@real-login` tests and the expired-session mock.

## 4. Break it

Each one should make a specific test fail. Predict which before you run it.

1. In `auth.setup.ts`, comment out the `storageState({ path })` line. What fails, and with what message?
2. In `transfer.spec.ts`, change `route.abort('connectionreset')` to `route.continue()` after the fetch. (Hint: the request goes twice.) What does the app show?
3. Remove `{ exact: true }` from the beneficiary select in `transfer-page.ts`. Read the strict-mode error.
4. Run the whole suite 3 times in a row *with* the real-login tests, quickly. What happens on the second or third run, and why? How would you fix it in CI without weakening the bank?
5. In `money.ts`, replace `toFils` with `Math.round(parseFloat(amount) * 100)`. Does any test fail? Why is the BigInt version still the right choice? (Try `parseFloat('9007199254740993.01')`.)
6. Delete the `if (customer !== 'priya') return;` line in `transfer.spec.ts`. Which test fails, and why does a top-level `beforeEach` run for it?

## 5. Explain it (interview questions)

| Question | Answer in one breath |
|---|---|
| How do you handle login in a big Playwright suite? | Setup project logs each role in once through the UI, saves storage state, every test starts from it; the API client reuses the same token. |
| How do you run tests in parallel against shared data? | Personas own their data; every created record is unique; tests assert on their own rows, never absolute totals; fixtures clean up. |
| When do you mock the network? | When reality can't be arranged on demand: a dropped reply, an expired session. Otherwise the real API, because mocks drift from it. |
| How do you test idempotency from the UI? | Let the request reach the server with `route.fetch`, drop the reply, retry, assert the same key and one debit. |
| What's a flaky test and how do you prevent one? | One that passes and fails without a code change. Web-first assertions, no sleeps, isolated data, `--repeat-each` before merging. |
| How do you know your tests would catch a bug? | Plant bugs in the app and see which tests fail (mutation testing). Today: 3 of 4 caught; the 4th was an equivalent mutant. |
| A known bug, but you don't want a red build? | `test.fail()` with the reason: green now, red when fixed. |
| Why `getByLabel` over CSS selectors? | It finds elements the way users and screen readers do, survives restyling, and fails if the label is broken. |

## 6. Gotchas met today

- **Top-level `beforeEach` runs for every test in the file**, including the Aniket `describe`, which has no "Everyday" account. Fixed with a guard; better would be one persona per file.
- **Snehal's Premier account has only 3 credits**, so "page 2 of credits" never existed. The paging test now uses debits and asserts "more than 20" first.
- **Priya's Everyday account was drained** to AED 4,734.86 by an earlier manual AED 10,000 transfer. Two tests (here and in the bank's smoke test) assumed it was rich.
- **`npx playwright install firefox`** downloads about 100 MB the first time.

## 7. The bugs this suite found (and where they live)

| Bug | Where | Test |
|---|---|---|
| "Total balance (1 accounts)" | novabank `pages/accounts/accounts.html` | accounts.spec "the total says 1 account" (fixed in NovaBank 1.2.0) |
| Expired session loses the page (`returnUrl=/`) | novabank `core/auth.interceptor.ts`: `router.url` read during the first navigation | login.spec "returns to the page" (fixed in NovaBank 1.2.0: `currentPlace()` uses the navigation in progress, or the browser address before the first navigation) |
| Smoke test assumed the first account holds > AED 10,000.01 | novabank `e2e/smoke.py` | fixed there |

## 8. Tested the tests

Four bugs planted in the Angular app, rebuilt, Chromium suite run:

| Planted bug | Caught by |
|---|---|
| Dashboard total skips frozen accounts | accounts "the total is the exact sum" |
| Paging drops the filters | statement "the next page keeps the filters" and "a page past the end" |
| A new Idempotency-Key on every send (so a retry pays twice) | transfer "the answer was lost" |
| `safeReturnUrl` removed (open redirect) | **nothing**, and that's correct |

Why the last one survived: Angular's `router.navigateByUrl('https://evil.example/phish')` doesn't leave the app. It treats the text as an in-app path, matches the `**` route and lands on Accounts. So the app's check is defence in depth, and the user-visible behaviour is the same with or without it: an *equivalent mutant*. The test stays, because it guards the outcome if someone later switches to `window.location.href = returnUrl`.

## 9. Quiz (Part 1)

1. What does `dependencies: ['setup']` guarantee, and what doesn't it guarantee?
2. Why does the Firefox project skip `@real-login` tests? What would you lose if Chromium skipped them too?
3. The access token lives 15 minutes and refresh tokens rotate. What would break if the suite took 20 minutes, and why would it break *only some* tests?
4. Why does `NovaBankApi` read the token from `.auth/*.json` instead of calling `/api/auth/login/`?
5. In the lost-reply test, why `route.fetch()` and not `route.abort()` on its own? What would the test prove with `abort()` alone?
6. Why is the expired-session test mocked, while the wrong-password test isn't?
7. Give two reasons the balance tests run as Snehal.
8. `cleanupPayees` deletes by name. What could go wrong, and why is it acceptable here?
9. What's the difference between `test.fail()`, `test.skip()` and `test.fixme()`? When is each right?
10. Explain "equivalent mutant" with today's example.
11. The CI tests novabank `v1.2.0`, not `main`. Give one advantage and one risk.
12. Why `timezoneId: 'Asia/Dubai'` in the config?

---

# Part 2a: lint as a flakiness check (Forge90 day 21a)

## 1. Key concepts

- **ESLint flat config** (`eslint.config.mjs`): one array of config objects, applied in order; later ones win. `files:` scopes a block to some paths.
- **Type-aware linting** (`projectService: true`): typescript-eslint asks the TypeScript compiler about types, so it can tell a `Promise` that nobody awaits from a plain value. That is what `@typescript-eslint/no-floating-promises` needs.
- **eslint-plugin-playwright**: rules that know Playwright's API. The ones turned to `error` here each stop a real failure mode:

| Rule | The bug it stops |
|---|---|
| `missing-playwright-await` | `expect(locator).toBeVisible()` without `await` returns a promise and asserts nothing; the test passes |
| `no-floating-promises` | `page.goto('/')` without `await`: the next line runs before the page loads |
| `no-wait-for-timeout` | fixed sleeps: slow when the app is fast, flaky when it's slow |
| `no-focused-test` | a forgotten `test.only` runs one test and CI calls the run green (the config's `forbidOnly` catches it too, but only at run time) |
| `no-force-option` | `click({ force: true })` clicks things a user couldn't (hidden, covered, disabled) |
| `prefer-web-first-assertions` | `expect(await loc.isVisible()).toBe(true)` checks once; `await expect(loc).toBeVisible()` retries |
| `no-conditional-in-test` | `if` in a test means some runs check less than others without anyone noticing |

- **Prettier vs ESLint**: Prettier owns formatting, ESLint owns behaviour. `eslint-config-prettier` (last in the array) turns off every ESLint rule that would fight Prettier.
- **CI order**: the `lint` job needs no bank and fails in about 30 s. `e2e` has `needs: lint`, so a lint error doesn't waste a 5-minute Docker build.

## 2. Run it

```bash
npm run lint             # ESLint
npm run format:check     # Prettier, no changes
npm run format           # Prettier, rewrites files
```

## 3. What it found on its first run

- 0 errors. 3 warnings in `tests/accounts.spec.ts` "a frozen account is marked": an `if/else` around `expect` inside a loop. Rewritten so the test splits the data first (frozen vs active) and asserts each group with no branch.
- Prettier reformatted 6 files (long `test(...)` lines). Markdown is left out of Prettier on purpose (`.prettierignore`), so tables in README and LEARN stay as written.

## 4. Break it

Make a file `tests/zz-probe.spec.ts` with a `test.only`, a `page.waitForTimeout(500)`, an `expect(...).toBeVisible()` without `await`, a `click({ force: true })` and a `page.goto('/')` without `await`. Run `npx eslint tests/zz-probe.spec.ts`. You should see five rules fire: `no-focused-test`, `no-wait-for-timeout`, `missing-playwright-await`, `no-force-option`, `no-floating-promises`. Delete the file.

## 5. Explain it

| Question | Short answer |
|---|---|
| Why does a missing `await` on `expect` pass? | The assertion returns a promise; the test function ends before it settles, so a failure is never reported (or lands in another test). |
| Why type-aware lint, given it's slower? | Without types ESLint can't know a call returns a promise, so it can't catch floating promises: the most common async bug in UI tests. |
| Why run lint as a separate CI job? | Fast feedback and no wasted Docker build; and the result is clearly "code quality" vs "the app is broken". |
| Why are warnings errors in CI? | Warnings nobody has to fix pile up until nobody reads them. |
| ESLint vs Prettier? | ESLint finds code that behaves wrongly; Prettier only formats. Keeping them apart means every lint error is worth reading. |

---

# Part 2b: accessibility scans with axe-core (Forge90 day 21b)

## 1. Key concepts

- **axe-core** is a rules engine that runs inside the page and checks the live DOM: missing labels, images without alt text, colour contrast, ARIA used wrongly, a page without a language or a title. `@axe-core/playwright`'s `AxeBuilder` injects it and returns `violations`, `passes` and `incomplete` (rules it couldn't decide, e.g. contrast over a background image).
- **WCAG 2.1 AA** is the level banks are held to. `withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa'])` runs only those rules, so a finding is a real standard failure, not a style tip.
- **Scan states, not URLs.** Errors, panels and review steps add DOM that the first load doesn't have. Each test drives the page into a state (field errors shown, one-time-code panel open, transfer review) and scans that.
- **`expect(issues).toEqual([])`** with a short list of `{ rule, impact, help, targets }` (see `src/a11y/scan.ts`) gives a failure message that says which rule broke on which element, instead of a 300-line axe dump.
- **What a zero means.** Automated tools find roughly a third of accessibility problems. A green scan means "no automatic failures", not "accessible"; keyboard order, focus after a dialog and screen-reader wording still need a person.

## 2. Run it

```bash
npx playwright test tests/accessibility.spec.ts
```

## 3. What it found

- **NovaBank 1.2.0: no WCAG 2.1 AA violations** in any of the 10 states, in Chromium and Firefox (23 tests incl. setup; 63/63 with `--repeat-each=3`). The app was built with labels on every field, `role="alert"` on errors and a high-contrast palette, and the scan confirms it.
- **Tested the test:** a probe added an `<img>` with no alt, an `<input>` with no label and light-grey text on white to the accounts page. The scan reported `image-alt`, `label` and `color-contrast`, so a zero is not a scanner that checks nothing. (On the transfer form axe ran 20 rules and passed them, including `color-contrast`, `label` and `select-name`.)
- **One lint false positive:** `playwright/prefer-locator` flagged `transferPage.fill(form)` because the method is named `fill`. Turned off in `eslint.config.mjs` with the reason written next to it.

## 4. Break it

1. In `novabank/frontend`, remove the `for` from the Amount `<label>` in the transfer template, rebuild the web container, run the spec. Expect `label` on `#amount` in "transfer form" (and the transfer tests that use `getByLabel('Amount (AED)')` fail too).
2. Change the primary button colour to `#9db8ff` on white. Expect `color-contrast`.
3. Delete `<html lang="en">`. Expect `html-has-lang` on every screen.

## 5. Explain it

| Question | Short answer |
|---|---|
| Why scan error states separately? | The error text, `aria-invalid` and alert regions only exist after a failed submit; a first-load scan never sees them. |
| Why only WCAG tags? | So every failure is a standard the bank must meet. `best-practice` rules are useful but would mix opinions into a red build. |
| A scan is green. Is the app accessible? | No: axe finds about a third of issues. Add keyboard-only runs, focus checks and a screen-reader pass. |
| What are `incomplete` results? | Rules axe couldn't decide (e.g. contrast on an image). They need a person; don't fail the build on them, do review them. |
| How did you know the scanner wasn't silently passing? | Planted three known faults and saw three rules fire. |

---

# Part 2c: visual regression with baselines made in CI (Forge90 day 21c)

## 1. Key concepts

- **`toHaveScreenshot()`** takes a screenshot and compares it with a saved picture (the **baseline**). The first run has nothing to compare with; `--update-snapshots` writes the baselines.
- **Baselines are per OS and browser.** The file name says so: `login-chromium-linux.png`. Mac and Linux draw fonts a pixel differently, so a Mac baseline fails on Linux CI every time. These tests only run where `VISUAL=1` (CI) and on Linux.
- **The baseline workflow** (`.github/workflows/update-visual-baselines.yml`, run by hand) starts the bank, takes the pictures on Linux and uploads them as an artifact. A person looks at each one and commits it. It has `contents: read` only, so it can't commit even by mistake. A wrong baseline would make the test pass on a broken page forever.
- **Masking.** `mask: [locator, ...]` paints those elements pink before comparing. Used for anything that changes between runs: balances, the transaction rows, counts, page numbers and the IBANs.
- **Tolerance.** `maxDiffPixelRatio: 0.001` in `playwright.config.ts`: up to 0.1% of pixels may differ (anti-aliasing). `animations: 'disabled'` and `caret: 'hide'` remove the usual sources of noise.

## 2. What happened when it was built

- The first baselines (CI run 46355754632) were checked by eye before committing, and the accounts picture showed IBANs that didn't match the local bank. **The IBANs change with the day the data is seeded**: `backend/banking/seed.py` draws account numbers from the same random generator as the transactions, and the number of transactions depends on the date. The file's own docstring says the same seed always gives the same IBANs, so this is a NovaBank bug. The visual tests now mask the IBANs. The fix in NovaBank is a separate decision.
- Second run (46356234569): all three pictures were right; the login picture was byte-for-byte identical across the two CI runs. Those are the committed baselines.
- **Fixed in NovaBank 1.2.1** (same day): identities got their own random generator, with a regression test that seeds on two dates. The visual tests then stopped masking IBANs and the baselines were retaken.
- **Fixed transactions for the statement picture** (NovaBank 1.5.0). Statements gained a heading for each day. The seed is relative to today, so the number of days, and with it the page's height, changes daily. A mask paints over an element but doesn't fix its size. The new baseline would have passed on the day it was taken and failed the next. `page.route` now answers the transactions call with three fixed rows, so the rows themselves are compared too. The functional statement tests still use the real API.
- **Reviewing those showed a second bug of the same kind:** the IBANs now matched, but Snehal's accounts were in a different order. Accounts are listed by opening time, and its time of day still came from the date-dependent generator. Fixed in NovaBank 1.2.2; CI moved to v1.2.2, and the baselines were retaken and reviewed a third time. Lesson: review every baseline as if it were a test result, because it is one.

## 3. Break it

1. In `novabank/frontend`, change the login card's padding, rebuild, push to a branch and run Playwright CI against it (`novabank_ref`). `login.png` fails, and the report shows expected / actual / diff side by side.
2. Remove one entry from `mask` in the accounts test. It passes today and fails after midnight (new seed date → new balances).
3. Run `VISUAL=1 npx playwright test tests/visual.spec.ts` on the Mac: skipped, by design. Remove the platform check and see the fail: no `-darwin` baselines exist.

## 4. Explain it

| Question | Short answer |
|---|---|
| Why make baselines in CI? | The checking machine must render like the one that made the picture; fonts differ per OS. |
| Why not let CI commit them? | Nobody would look at them, and a wrong baseline makes a bug the expected result. The commit should also be a person's. |
| What do you mask, and what's the risk? | Data that changes per run. Masking too much tests nothing, so mask the smallest element and keep the layout around it. |
| Visual tests vs functional tests? | Functional tests prove the page works; visual tests prove it looks right (CSS not loaded, overlap, layout collapse). |
| How did visual testing find a backend bug? | Reviewing the first baselines showed IBANs that differed from the local bank, so the seed isn't deterministic. |

---

# Part 2d: sharding with a merged report (Forge90 day 21d)

## 1. Key concepts

- **Workers** are parallel processes on one machine. **Shards** split the suite across machines. CI uses both: 2 shards × 2 workers.
- **`--shard=1/2`** runs the first half. With `fullyParallel: true` Playwright splits by test; without it, by file, so one long file can make a shard slow.
- **Each shard has its own bank.** Separate Docker stacks mean shards can't change each other's balances, and each stack has its own login limit (10 a minute).
- **The setup project runs in every shard**, because each machine needs its own saved logins. So 98 results become 101 (3 more logins).
- **Blob report:** a machine-readable result file per shard, with traces and screenshots. `npx playwright merge-reports --reporter=html <folder>` turns several into one HTML report.
- **`fail-fast: false`** lets the other shard finish when one fails. **`if: !cancelled()`** on the report job makes the report exist when something failed, which is when you need it. The job is skipped when lint failed, since there is nothing to merge.

## 2. What the first run showed (CI 46893398249)

| Step | Before (1 machine) | Shard 1 | Shard 2 |
|---|---|---|---|
| Start the bank | 46 s | 53 s | 51 s |
| Install browsers | 18 s | 27 s | **333 s** |
| Run the suite | 49 s | 24 s | 45 s |

- **The tests got barely faster** (49 s → 45 s, because you wait for the slowest shard). Playwright splits by number of tests, not by time.
- **The fixed cost dominates.** Starting a bank takes as long as running every test.
- **More machines, more chances of a slow one.** Shard 2's browser download took 5.5 minutes, so the whole run took 8 minutes instead of 2.5. One run is not a trend; watch the next ones.

## 3. Try it locally

```bash
CI=1 npx playwright test --shard=1/2 && mkdir -p all-blob-reports && cp blob-report/*.zip all-blob-reports/
CI=1 npx playwright test --shard=2/2 && cp blob-report/*.zip all-blob-reports/
npx playwright merge-reports --reporter=html all-blob-reports && npx playwright show-report
```

Leave a minute between the two runs: both log in to the same local bank.

## 4. Break it

1. Set `fullyParallel: false` and run `npx playwright test --list --shard=1/2`, then `2/2`. How uneven is the split now, and why?
2. Remove `if: ${{ !cancelled() ... }}` from the report job, then make one test fail on a branch. Which job is missing, and what can't you see?
3. Give both shards the same artifact name. Predict the upload error.

## 5. Explain it

| Question | Short answer |
|---|---|
| Workers or shards? | Workers first: they're free until the machine runs out of CPU. Shards when one machine isn't enough. |
| When is sharding worth it? | When test time is much larger than the set-up time every shard repeats. Here it isn't yet, and I can show the numbers. |
| Why merge the reports? | One place to see every failure. Otherwise you open one report per shard and can miss one. |
| A shard is always slower. What do you do? | Check the split (by test or by file), move slow tests down to the API, then look at the fixed cost. |
| What must be true of tests before you shard? | They can't depend on order or on each other's data. |
