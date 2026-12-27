import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home page renders the product heading and demonstration notice', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'BenefitIQ' })).toBeVisible();

  const notice = page.getByRole('region', { name: 'About this demonstration' });
  await expect(notice).toContainText('public plan data and synthetic households');
  await expect(notice).toContainText('does not enroll anyone in coverage');
  await expect(notice).toContainText('does not give medical, legal, tax or insurance advice');
});

test('home page has no axe violations', async ({ page }) => {
  await page.goto('/');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.passes.length).toBeGreaterThan(0);
  expect(results.violations).toEqual([]);
});
