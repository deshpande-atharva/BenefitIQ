import { expect, test } from '@playwright/test';
import { adviceOn, cutOffUrl, enterPassword, signIn, violations } from './people';

const standing = '[data-standing]';

test('employee pages say so when the API is down', async ({ page }) => {
  await signIn(page, 'harbor.employee3@example.test');
  for (const path of ['/offer', '/compare', '/household', '/plans/90001WI0010002-01', '/account']) {
    await page.goto(`${cutOffUrl}${path}`);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'cannot be shown right now',
    );
    await expect(page.getByRole('main')).not.toContainText('$');
    expect(await violations(page)).toEqual([]);
    expect(await adviceOn(page)).toBeNull();
  }
});

test('employer pages say so when the API is down', async ({ page }) => {
  await signIn(page, 'harbor.approver@example.test');
  for (const path of ['/employer/policy', '/employer/safe-harbors', '/employer/classes']) {
    await page.goto(`${cutOffUrl}${path}`);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'cannot be shown right now',
    );
    await expect(page.getByRole('table')).toHaveCount(0);
    expect(await violations(page)).toEqual([]);
  }
});

test('sign-in says so when the identity provider is down', async ({ page }) => {
  await page.goto(`${cutOffUrl}/offer`);
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/try again/i);
  await expect(page).toHaveURL(
    /problem=unavailable.*return_to=%2Foffer|return_to=%2Foffer.*problem=unavailable/,
  );
  expect(await violations(page)).toEqual([]);
});

test('a result that the server cannot check is marked, and nothing stays when none can be calculated', async ({
  page,
}) => {
  await signIn(page, 'prairie.employee2@example.test', '/compare');
  await page.route('**/compare/verify', (route) => route.abort());
  await page.getByLabel('Prices of care').selectOption('3/2');
  await expect(page.locator(standing)).toHaveAttribute('data-standing', 'unconfirmed');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Do not rely on it');
  expect(await violations(page)).toEqual([]);
  await page.unroute('**/compare/verify');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator(standing)).toHaveAttribute('data-standing', 'confirmed');

  await page.route('**/compare/inputs?*', (route) => route.abort());
  await page.getByLabel('Month').selectOption('2027-03-01');
  await expect(page.locator(standing)).toHaveAttribute('data-standing', 'failed');
  await expect(page.getByRole('table')).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
});

test('a session that ends during the comparison leads back to the same choices', async ({
  page,
  context,
}) => {
  await signIn(page, 'prairie.employee3@example.test', '/compare');
  await context.clearCookies({ name: 'benefitiq_session' });
  await page.getByLabel('Prices of care').selectOption('1/2');
  await page.waitForURL('**/sign-in?**');
  expect(new URL(page.url()).searchParams.get('return_to')).toBe(
    '/compare?month=2027-01-01&multiplier=1%2F2',
  );
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  // The provider may still know the person, and then asks for nothing.
  await page.waitForURL((url) => url.pathname === '/compare' || url.pathname.includes('/realms/'));
  if (!page.url().includes('/compare')) await enterPassword(page, 'prairie.employee3@example.test');
  await page.waitForURL('**/compare?**');
  await expect(page.getByLabel('Prices of care')).toHaveValue('1/2');
});

test('a session that ends while the household is edited saves nothing', async ({
  page,
  context,
}) => {
  await signIn(page, 'harbor.employee3@example.test', '/household');
  await context.clearCookies({ name: 'benefitiq_session' });
  await page.getByLabel('Yearly household income').fill('1');
  await page.getByRole('button', { name: 'Save and recalculate' }).click();
  await page.waitForURL('**/sign-in?**');
  expect(new URL(page.url()).searchParams.get('return_to')).toBe('/household');
});
