import { expect, test, type Page } from '@playwright/test';
import { signIn, violations } from './people';

const standing = (page: Page) => page.locator('[data-standing]');
const hashOn = async (page: Page) => (await standing(page).getAttribute('data-hash')) ?? '';

const settings = [
  { multiplier: '1/2', decision: 'ACCEPTED', variation: '', highUse: true },
  { multiplier: '3/2', decision: 'ACCEPTED', variation: 'SILVER_87', highUse: false },
  { multiplier: '1/1', decision: 'OPTED_OUT', variation: 'SILVER_94', highUse: false },
  { multiplier: '3/2', decision: 'OPTED_OUT', variation: 'LIMITED_COST_SHARING', highUse: true },
] as const;

/** Changes the choices in the browser, then loads the same address, which the API answers. */
async function expectParity(page: Page) {
  const seen = new Set<string>();
  await page.goto('/compare');
  for (const { multiplier, decision, variation, highUse } of settings) {
    await page.getByLabel('Prices of care').selectOption(multiplier);
    await page.getByLabel('Your decision').selectOption(decision);
    await page.getByLabel(/^Plan variation/).selectOption(variation);
    await page
      .getByRole('checkbox', { name: 'Hospital stay and specialty medicine' })
      .setChecked(highUse);
    await expect(standing(page)).toHaveAttribute('data-standing', 'confirmed');
    const calculated = await hashOn(page);
    expect(calculated).toMatch(/^[\da-f]{64}$/);
    await page.reload();
    await expect(standing(page)).toHaveAttribute('data-standing', 'served');
    expect(await hashOn(page)).toBe(calculated);
    seen.add(calculated);
  }
  expect(seen.size).toBe(settings.length);
}

for (const username of [
  'prairie.employee1',
  'prairie.employee2',
  'prairie.employee3',
  'harbor.employee3',
])
  test(`the browser and the API agree for ${username}`, async ({ page }) => {
    await signIn(page, `${username}@example.test`);
    await expectParity(page);
  });

/** A fixed sequence, so that a failure can be repeated. */
function* numbers(seed: number): Generator<number, never> {
  for (let at = seed; ;) {
    at = (at * 48_271) % 2_147_483_647;
    yield at;
  }
}

test('the browser and the API agree for generated households', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'harbor.employee2@example.test');
  const sequence = numbers(20_270_101);
  const below = (limit: number) => sequence.next().value % limit;
  for (let household = 0; household < 4; household += 1) {
    await page.goto('/household');
    await expect(page.getByRole('button', { name: 'Save and recalculate' })).toBeVisible();
    const remove = page.getByRole('button', { name: 'Remove dependent 1' });
    while ((await remove.count()) > 0) await remove.click();
    await page.getByLabel('Yearly household income').fill(String(15_000 + below(120_000)));
    await page.getByLabel('I use tobacco').setChecked(below(2) === 1);
    for (let index = 0; index < household; index += 1) {
      await page.getByRole('button', { name: 'Add a dependent' }).click();
      const dependent = page.getByRole('group', { name: `Dependent ${String(index + 1)}` });
      const spouse = index === 0;
      await dependent.getByLabel('Relationship').selectOption(spouse ? 'SPOUSE' : 'CHILD');
      const year = spouse ? 1965 + below(30) : 2003 + below(22);
      await dependent
        .getByLabel('Date of birth')
        .fill(`${String(year)}-0${String(1 + below(9))}-15`);
    }
    await page.getByRole('button', { name: 'Save and recalculate' }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Saved from');
    await expectParity(page);
  }
});

test('a difference is shown, and the result of the server counts', async ({ page }) => {
  await page.route('**/compare/inputs?*', async (route) => {
    const response = await route.fetch();
    const { data } = (await response.json()) as { data: string };
    const altered = data.replaceAll('700000', '600000');
    expect(altered).not.toBe(data);
    await route.fulfill({ response, json: { data: altered } });
  });
  await signIn(page, 'prairie.employee1@example.test', '/compare');
  await page.getByLabel('Prices of care').selectOption('3/2');
  await expect(standing(page)).toHaveAttribute('data-standing', 'different');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'The result of the server is shown',
  );
  expect(await violations(page)).toEqual([]);
  const shown = await hashOn(page);
  await page.reload();
  await expect(standing(page)).toHaveAttribute('data-standing', 'served');
  expect(await hashOn(page)).toBe(shown);
});
