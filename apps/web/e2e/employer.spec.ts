import { expect, test, type Page } from '@playwright/test';
import { overflowOn, saidOn, signIn, tabTo, violations } from './people';

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

/** An employer may see its own records and terms, and nothing about plans or households. */
async function expectSound(page: Page) {
  expect(await violations(page)).toEqual([]);
  const said = await saidOn(page);
  const markup = await page.content();
  for (const text of [said, markup]) {
    expect(text).not.toMatch(/\b\d{5}[A-Z]{2}\d{7}\b/);
    expect(text).not.toMatch(/Example (?:Lean|Plain|Steady|Broad|Full|Unclear|Issuer)/);
    expect(text).not.toMatch(/premium tax credit|household|PTC_/i);
    expect(text).not.toMatch(/EMPLOYEE_PTC|worst case|deductible/i);
  }
}

test('an administrator sees the terms, the safe harbors and the class summary', async ({
  page,
}) => {
  await signIn(page, 'prairie.admin@example.test', '/employer/policy');
  await expect(heading(page, 'ICHRA terms for 2027')).toBeVisible();
  await expect(page.getByRole('main')).toContainText(
    'Version 1 for the plan year from January 1, 2027',
  );
  const check = page.getByRole('region', { name: 'Check against the class rules' });
  await expect(check).toContainText('Passed. No rule that BenefitIQ checks is broken.');
  await expect(check).toContainText('54.9802-4');
  await expect(page.getByRole('table', { name: /^Monthly allowance for / }).first()).toContainText(
    /\$\d/,
  );
  await expectSound(page);

  await page.getByRole('link', { name: 'Safe harbors' }).click();
  await expect(heading(page, 'Safe harbors')).toBeFocused();
  const table = page.getByRole('table', { name: /^Safe harbors in January 2027/ });
  await expect(table.locator('tbody tr')).toHaveCount(42);
  for (const name of ['Form W-2 wages', 'Rate of pay', 'Federal poverty line'])
    await expect(table.getByRole('columnheader', { name })).toBeVisible();
  for (const state of ['.state-met', '.state-not-met', '.state-not-applicable'])
    await expect(table.locator(state).first()).toBeVisible();
  const cell = table.locator('td', { has: page.locator('.state-met') }).first();
  await cell.locator('summary').click();
  await expect(cell).toContainText('Required contribution percentage');
  await expect(cell).toContainText('Engine');
  await expectSound(page);

  await page.getByLabel('Month').selectOption('2027-07-01');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('table', { name: /^Safe harbors in July 2027/ })).toBeVisible();

  await page.getByRole('link', { name: 'Class summary' }).click();
  await expect(heading(page, 'Class summary')).toBeFocused();
  const classes = page.getByRole('table', { name: /^Employees by class and safe harbor/ });
  await expect(classes).toContainText(/\d+ met/);
  const counts = await classes.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) => ({
      offered: Number(row.querySelectorAll('td')[1]?.textContent),
      sums: [...row.querySelectorAll('ul')].map((list) =>
        [...list.querySelectorAll('li')].reduce(
          (sum, item) => sum + Number.parseInt(item.textContent, 10),
          0,
        ),
      ),
    })),
  );
  for (const { offered, sums } of counts)
    expect(sums).toEqual(offered > 0 ? Array.from({ length: 6 }, () => offered) : []);
  await expectSound(page);
});

test('the employer journey works with the keyboard alone', async ({ page }) => {
  await signIn(page, 'harbor.viewer@example.test');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await tabTo(page, /^ICHRA terms$/);
  await page.keyboard.press('Enter');
  await expect(heading(page, 'ICHRA terms for 2027')).toBeFocused();
  await tabTo(page, /rules that were checked$/);
  await page.keyboard.press('Enter');
  await expect(page.locator('details[open]')).toHaveCount(1);
  await page.goto('/employer/safe-harbors');
  await tabTo(page, /^Month$/);
  await page.keyboard.press('ArrowDown');
  await tabTo(page, /^Show$/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table', { name: /^Safe harbors in February 2027/ })).toBeVisible();
  await tabTo(page, /^Details for /);
  await page.keyboard.press('Enter');
  await expect(page.locator('details[open]')).toHaveCount(1);
  await page.goto('/employer/classes');
  const classes = page.getByRole('region', { name: /^Employees by class/ });
  await expect(classes).toBeVisible();
  await tabTo(page, /Form W-2 wages/);
  await expect(classes).toBeFocused();
});

test('each side is refused the pages of the other', async ({ browser }) => {
  const visit = async (username: string, paths: readonly string[]) => {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, username);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('alert')).toHaveText(
        'Your account has no access to this page.',
      );
      await expect(page.getByRole('table')).toHaveCount(0);
      expect(await violations(page)).toEqual([]);
    }
    await page.context().close();
  };
  await visit('prairie.approver@example.test', [
    '/offer',
    '/compare',
    '/household',
    '/plans/90001WI0010002-01',
  ]);
  await visit('harbor.employee3@example.test', [
    '/employer/policy',
    '/employer/safe-harbors',
    '/employer/classes',
  ]);
});

test('employer pages fit a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'prairie.viewer@example.test', '/employer/policy');
  for (const path of ['/employer/policy', '/employer/safe-harbors', '/employer/classes']) {
    await page.goto(path);
    await expect(page.getByRole('table').first()).toBeVisible();
    expect(await overflowOn(page)).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
  }
});
