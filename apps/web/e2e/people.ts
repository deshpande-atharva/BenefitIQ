import AxeBuilder from '@axe-core/playwright';
import { testPassword } from '@benefitiq/test-support';
import type { Page } from '@playwright/test';

/** A second web app that knows the sessions and can reach neither the API nor the provider. */
export const cutOffUrl = 'http://127.0.0.1:3101';

export async function signIn(page: Page, username: string, path = '/account'): Promise<void> {
  await page.goto(path);
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await enterPassword(page, username);
  await page.waitForURL((url) => url.pathname === path.split('?', 1)[0]);
}

export async function enterPassword(page: Page, username: string): Promise<void> {
  await page.getByLabel(/username|email/i).fill(username);
  await page.getByRole('textbox', { name: 'Password' }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

export const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => ({
    id,
    at: nodes.slice(0, 3).map(({ html }) => html),
  }));

/** Presses Tab until the focus is on the control with this name. */
export async function tabTo(page: Page, name: RegExp, limit = 60): Promise<void> {
  // Controls arrive with the content, so counting starts when nothing is loading any more.
  await page.locator('.loading').first().waitFor({ state: 'detached' });
  for (let presses = 0; presses < limit; presses += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate(() => {
      const at = document.activeElement;
      const labels =
        at instanceof HTMLInputElement || at instanceof HTMLSelectElement
          ? [...(at.labels ?? [])]
          : [];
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
}

/** Everything that the page says, with the parts that are folded away. */
export const saidOn = (page: Page): Promise<string> =>
  page.evaluate(() =>
    [...document.querySelectorAll('header, main, footer')]
      .map((part) => part.textContent)
      .join('\n'),
  );

const advice =
  /\b(best|recommended|we recommend|top (?:pick|choice|plan)|ideal|optimal|winner|winning|perfect|superior|smart(?:est)? choice|good value|great value|(?:best|better) deal|we suggest|you should (?:choose|pick|buy|take))\b/i;

/** Words that would turn a comparison into advice. */
export const adviceOn = async (page: Page) => advice.exec(await saidOn(page))?.[0] ?? null;

/** How far the page is wider than the window. Only a table may scroll sideways, inside its frame. */
export const overflowOn = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
