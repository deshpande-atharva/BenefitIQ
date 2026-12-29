import AxeBuilder from '@axe-core/playwright';
import { seedTenants, unassignedUser } from '@benefitiq/database/seed';
import { testPassword, testWebUrl } from '@benefitiq/test-support';
import { expect, test, type Page } from '@playwright/test';

const roleNames = {
  EMPLOYER_ADMIN: 'Plan sponsor administrator',
  EMPLOYER_APPROVER: 'Plan sponsor approver',
  EMPLOYER_VIEWER: 'Plan sponsor viewer',
  EMPLOYEE: 'Employee',
};

const people = seedTenants.flatMap((tenant) =>
  (['EMPLOYER_ADMIN', 'EMPLOYEE'] as const).map((role) => {
    const user = tenant.users.find((candidate) => candidate.role === role);
    if (!user) throw new Error(`${tenant.name} has no ${role}`);
    return { tenant, role, user };
  }),
);

async function signIn(page: Page, username: string) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await page.getByLabel(/username|email/i).fill(username);
  await page.getByRole('textbox', { name: 'Password' }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL('**/account');
}

const violations = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations;

for (const { tenant, role, user } of people)
  test(`${user.displayName} sees their own employer and role, and signs out`, async ({
    page,
    context,
  }) => {
    await signIn(page, user.username);
    await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
    await expect(page.getByText(user.displayName)).toBeVisible();
    await expect(page.getByText(tenant.name)).toBeVisible();
    await expect(page.getByText(roleNames[role], { exact: true })).toBeVisible();
    const other = seedTenants.find((candidate) => candidate !== tenant);
    await expect(page.getByText(other?.name ?? '')).toHaveCount(0);

    const own = page.getByRole('region', { name: 'My information' });
    if (role === 'EMPLOYEE') {
      const record = tenant.employees.find(({ recordId }) => recordId === user.employeeId);
      await expect(own).toContainText(
        `County ${record?.residence.at(-1)?.value.countyFips ?? '?'}`,
      );
      await expect(own.getByRole('row', { name: /^You/ })).toContainText(
        record?.dateOfBirth ?? '?',
      );
    } else await expect(own).toHaveCount(0);
    expect(await violations(page)).toEqual([]);

    const cookies = await context.cookies(testWebUrl);
    expect(cookies).toEqual([
      expect.objectContaining({
        name: 'benefitiq_session',
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        // Plain HTTP on this machine. Over HTTPS the cookie is Secure.
        secure: false,
      }),
    ]);
    expect(cookies[0]?.expires).toBeGreaterThan(Date.now() / 1000);
    const visible = await page.evaluate(() =>
      JSON.stringify([
        document.cookie,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
      ]),
    );
    expect(visible).toBe('["",[],[]]');
    expect(await page.content()).not.toMatch(/eyJ[\w-]+\./);

    const addresses: string[] = [];
    page.on('request', (request) => void addresses.push(request.url()));
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(`${testWebUrl}/`);
    expect(addresses.some((address) => address.includes('/logout?'))).toBe(true);
    expect(addresses.join(' ')).not.toMatch(/eyJ|id_token/);
    expect(await context.cookies(testWebUrl)).toEqual([]);
    await page.goBack();
    await expect(page.getByText(user.displayName)).toHaveCount(0);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/sign-in\?return_to=%2Faccount$/);
    // The provider's session ended too, so it asks for the password again.
    await page.getByRole('button', { name: 'Continue to sign in' }).click();
    await expect(page.getByRole('textbox', { name: 'Password' })).toBeVisible();
  });

test('a user without an employer is told so', async ({ page }) => {
  await signIn(page, unassignedUser.username);
  await expect(page.getByText('You do not belong to an employer.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'My information' })).toHaveCount(0);
});

test('signed-out pages are clear and accessible', async ({ page }) => {
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in\?return_to=%2Faccount$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('You are signed out.')).toBeVisible();
  expect(await violations(page)).toEqual([]);
  for (const problem of ['expired', 'refused', 'unregistered', 'unavailable', 'sign-out']) {
    await page.goto(`/sign-in?problem=${problem}`);
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  }
});

test('an ended session asks for a new sign-in and keeps the destination', async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: 'benefitiq_session', value: 'A'.repeat(43), url: testWebUrl }]);
  await page.goto('/account');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Your session has ended. Sign in again to continue.',
  );
  await expect(page).toHaveURL(/return_to=%2Faccount/);
});

test('the whole sign-in works with the keyboard alone', async ({ page }) => {
  const user = seedTenants[0].users[0];
  const tabTo = async (name: RegExp) => {
    for (let presses = 0; presses < 20; presses += 1) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const at = document.activeElement;
        const labels = at instanceof HTMLInputElement ? [...(at.labels ?? [])] : [];
        return (
          labels
            .map((item) => item.textContent)
            .join(' ')
            .trim() || (at?.textContent ?? '').trim()
        );
      });
      if (name.test(label)) return;
    }
    throw new Error(`Tab never reached ${String(name)}`);
  };
  await page.goto('/');
  await tabTo(/^Go to your account$/);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/sign-in**');
  await tabTo(/^Continue to sign in$/);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/realms/**');
  // The provider puts the focus in the first field.
  await expect(page.getByLabel(/username|email/i)).toBeFocused();
  await page.keyboard.type(user?.username ?? '');
  await tabTo(/^Password/);
  await page.keyboard.type(testPassword);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/account');
  await tabTo(/^Sign out$/);
  await page.keyboard.press('Enter');
  await page.waitForURL(`${testWebUrl}/`);
});

test('a state change from another site is refused', async ({ page, context }) => {
  await signIn(page, seedTenants[0].users[0]?.username ?? '');
  for (const path of ['/auth/sign-out', '/auth/sign-in']) {
    const response = await context.request.post(path, {
      headers: { origin: 'https://evil.example.test' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(403);
    expect((await context.request.get(path)).status()).toBe(405);
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
});
