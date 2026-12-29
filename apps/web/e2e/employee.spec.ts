import { expect, test, type Page } from '@playwright/test';
import { adviceOn, overflowOn, saidOn, signIn, tabTo, violations } from './people';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const standing = (page: Page) => page.locator('[data-standing]');
const ranking = (page: Page) => page.getByRole('table', { name: /^Estimated total cost/ });

/** What holds for every page and state that an employee sees. */
async function expectSound(page: Page) {
  expect(await violations(page)).toEqual([]);
  expect(await adviceOn(page)).toBeNull();
  expect(await saidOn(page)).toContain('BenefitIQ does not enroll you');
  expect(await saidOn(page)).toMatch(/not a recommendation/);
}

const totals = (page: Page) =>
  ranking(page)
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) => ({
        plan: row.querySelector('th a')?.textContent ?? '',
        cents: Number((row.querySelector('td.amount')?.textContent ?? '').replace(/\D/g, '')),
      })),
    );

test('an employee sees the offer, compares plans and opens one', async ({ page }) => {
  await signIn(page, 'prairie.employee1@example.test', '/offer');

  await expect(heading(page, 'Your ICHRA offer')).toBeVisible();
  const offer = page.getByRole('region', { name: 'What your employer offers' });
  await expect(offer).toContainText(/Monthly allowance for you alone\$\d/);
  await expect(offer).toContainText('Version 1 for the plan year from January 1, 2027');
  const test1 = page.getByRole('region', { name: 'Your premium tax credit test for January 2027' });
  await expect(test1).toContainText('Required contribution percentage');
  await expect(test1).toContainText('derived from Exchange PUFs');
  await expect(test1).toContainText('not estimated');
  await expectSound(page);

  await page.getByRole('link', { name: 'Compare plans', exact: true }).click();
  await expect(heading(page, 'Compare plans')).toBeFocused();
  await expect(standing(page)).toHaveAttribute('data-standing', 'served');
  const first = await totals(page);
  expect(first.length).toBeGreaterThan(2);
  expect(first).toEqual([...first].sort((a, b) => a.cents - b.cents));
  await expect(ranking(page).getByRole('columnheader', { name: 'Total cost' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  );
  await expect(
    ranking(page)
      .getByText(/^Leaves out \d+ kinds of cost/)
      .first(),
  ).toBeVisible();
  await expectSound(page);

  await page
    .getByLabel('Show the order for')
    .selectOption({ label: 'Hospital stay and specialty medicine' });
  await expect(
    page.getByRole('heading', { level: 2, name: 'Hospital stay and specialty medicine' }),
  ).toBeVisible();
  expect(await totals(page)).not.toEqual(first);
  const unranked = page.getByRole('region', { name: /^Plans without a complete total/ });
  await expect(unranked.getByRole('row', { name: /Example Unclear Gold/ })).toContainText(
    'Partial',
  );
  await expect(ranking(page)).not.toContainText('Example Unclear Gold');

  const excluded = page.getByRole('region', { name: /^Plans left out/ });
  await excluded.getByText('Show the plans and the reasons').click();
  await expect(excluded.getByRole('row').nth(1)).toBeVisible();

  const reversal = page.getByRole('region', { name: 'Does the order of two plans change?' });
  await reversal
    .getByLabel('First plan')
    .selectOption({ label: 'Example Lean Bronze (90001WI0010001-01)' });
  await reversal
    .getByLabel('Second plan')
    .selectOption({ label: 'Example Full Platinum (90002WI0020003-01)' });
  await expect(reversal).toContainText('Yes. Which plan costs less depends on the care.');
  await expectSound(page);

  await ranking(page).getByRole('link', { name: 'Example Broad Gold' }).click();
  await expect(heading(page, 'Plan detail')).toBeFocused();
  await expect(page.getByRole('heading', { level: 2, name: 'Example Broad Gold' })).toBeVisible();
  const services = page.getByRole('region', { name: 'Service by service' });
  await expect(services.getByRole('row').nth(1)).toContainText(/of \$1,500\.00/);
  await expect(
    page.getByRole('region', { name: 'In-network worst case for the year' }),
  ).toContainText('It leaves out:');
  await expect(page.getByRole('region', { name: 'What this relies on' })).toContainText(
    /dataset \d+/,
  );
  await expectSound(page);
});

/** Holds the scripts back, so that the page is there but does nothing yet. */
async function openWithoutScripts(page: Page, path: string): Promise<() => void> {
  const release = Promise.withResolvers<undefined>();
  await page.route('**/*.js*', async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return () => {
    release.resolve(undefined);
  };
}

test('choices made before the page is ready are not lost', async ({ page }) => {
  await signIn(page, 'prairie.employee2@example.test');
  const startScripts = await openWithoutScripts(page, '/compare');
  const care = page.getByRole('checkbox', { name: 'No care' });
  await page.getByLabel('Prices of care').selectOption('3/2');
  await care.uncheck();
  startScripts();
  await expect(standing(page)).toHaveAttribute('data-standing', 'confirmed');
  await expect(care).not.toBeChecked();
  await expect(page).toHaveURL(/multiplier=3%2F2/);
});

test('views chosen before the page is ready are not lost', async ({ page }) => {
  await signIn(page, 'prairie.employee2@example.test');
  const startScripts = await openWithoutScripts(page, '/compare');
  const title = 'Hospital stay and specialty medicine';
  await page.getByLabel('Show the order for').selectOption({ label: title });
  await page
    .getByLabel('First plan')
    .selectOption({ label: 'Example Lean Bronze (90001WI0010001-01)' });
  await page
    .getByLabel('Second plan')
    .selectOption({ label: 'Example Full Platinum (90002WI0020003-01)' });
  startScripts();
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  await expect(page.getByLabel('Show the order for').locator('option:checked')).toHaveText(title);
  await expect(page.getByText('Yes. Which plan costs less depends on the care.')).toBeVisible();
});

test('a dependent can be added only once the page is ready', async ({ page }) => {
  await signIn(page, 'prairie.employee2@example.test');
  const startScripts = await openWithoutScripts(page, '/household');
  const add = page.getByRole('button', { name: 'Add a dependent' });
  await expect(add).toBeDisabled();
  const income = page.getByLabel('Yearly household income, in dollars');
  await income.fill('43210');
  startScripts();
  await expect(add).toBeEnabled();
  await expect(income).toHaveValue('43210');
});

test('a plan with an unclear rule shows what is unknown and never zero', async ({ page }) => {
  await signIn(page, 'prairie.employee2@example.test', '/compare');
  await page
    .getByLabel('Show the order for')
    .selectOption({ label: 'Hospital stay and specialty medicine' });
  await page
    .getByRole('region', { name: /^Plans without a complete total/ })
    .getByRole('link', { name: 'Example Unclear Gold' })
    .click();
  await expect(page.getByText('Total cost: At least $')).toBeVisible();
  await expect(page.locator('.state-partial').first()).toBeVisible();
  const unclear = page.locator('td.amount', {
    has: page.locator('.state-unknown, .state-unsupported'),
  });
  expect(await unclear.count()).toBeGreaterThan(0);
  for (const text of await unclear.allTextContents()) expect(text).not.toMatch(/^\$0\.00/);
  await expectSound(page);
});

test('an employee changes the household and sees new results', async ({ page }) => {
  await signIn(page, 'harbor.employee1@example.test', '/household');
  await expect(heading(page, 'Your household')).toBeVisible();
  await expectSound(page);

  const income = page.getByLabel('Yearly household income, in dollars');
  await income.fill('a lot');
  await page.getByRole('button', { name: 'Save and recalculate' }).click();
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Nothing was saved.');
  await expect(income).toHaveValue('a lot');
  await expect(income).toHaveAttribute('aria-invalid', 'true');
  await expect(income).toHaveAccessibleDescription(/must be an amount/);
  await expectSound(page);

  while ((await page.getByRole('button', { name: 'Remove dependent 1' }).count()) > 0)
    await page.getByRole('button', { name: 'Remove dependent 1' }).click();
  await page.getByRole('button', { name: 'Add a dependent' }).click();
  await expect(page.getByLabel('Relationship')).toBeFocused();
  await income.fill('52,000');
  await page.getByLabel('Date of birth').fill('2099-01-01');
  await page.getByRole('button', { name: 'Save and recalculate' }).click();
  await expect(page.getByLabel('Date of birth')).toHaveAttribute('aria-invalid', 'true');
  await expectSound(page);

  await page.getByLabel('Date of birth').fill('2015-06-01');
  await page.getByRole('button', { name: 'Save and recalculate' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    'Saved from January 2027 on.',
  );
  const result = page.getByRole('region', {
    name: 'Your premium tax credit test for January 2027',
  });
  const before = await result.textContent();
  await expectSound(page);
  await income.fill('520000');
  await page.getByRole('button', { name: 'Save and recalculate' }).click();
  await expect(result).not.toHaveText(before ?? '');

  await page.reload();
  await expect(income).toHaveValue('520000.00');
  await expect(page.getByLabel('Date of birth')).toHaveValue('2015-06-01');
});

test('the employee journey works with the keyboard alone', async ({ page }) => {
  await signIn(page, 'prairie.employee3@example.test');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await tabTo(page, /^Your offer$/);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Your ICHRA offer')).toBeFocused();
  await page.goto('/compare');
  await tabTo(page, /^Prices of care$/);
  await page.keyboard.press('End');
  await expect(standing(page)).toHaveAttribute('data-standing', 'confirmed');
  await tabTo(page, /^Hospital stay and specialty medicine$/);
  await page.keyboard.press('Space');
  await expect(
    page.getByRole('checkbox', { name: 'Hospital stay and specialty medicine' }),
  ).not.toBeChecked();
  await expect(standing(page)).toHaveAttribute('data-standing', 'confirmed');
  await tabTo(page, /^Show the order for$/);
  await page.keyboard.press('ArrowDown');
  await tabTo(page, /^Example /);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Plan detail')).toBeFocused();
  await page.goto('/household');
  await tabTo(page, /^Yearly household income/);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('nothing');
  await tabTo(page, /^Save and recalculate$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Nothing was saved.');
  await tabTo(page, /^Yearly household income/);
  await expect(page.getByLabel('Yearly household income, in dollars')).toBeFocused();
});

test('employee pages fit a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'prairie.employee1@example.test', '/offer');
  for (const [path, content] of [
    ['/offer', page.getByRole('region', { name: 'What your employer offers' })],
    ['/compare', ranking(page)],
    ['/plans/90001WI0010002-01', page.getByRole('region', { name: 'Service by service' })],
    ['/household', page.getByRole('button', { name: 'Save and recalculate' })],
  ] as const) {
    await page.goto(path);
    await expect(content).toBeVisible();
    expect(await overflowOn(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
  }
});
