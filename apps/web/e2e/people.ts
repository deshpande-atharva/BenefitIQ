import AxeBuilder from '@axe-core/playwright';
import { testPassword } from '@benefitiq/test-support';
import { expect, type Page } from '@playwright/test';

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

/**
 * How far the page is wider than the window, and what reaches farthest to the right. Only a table
 * may scroll sideways, inside its frame.
 */
const overflowOn = (page: Page) =>
  page.evaluate(() => {
    const px = document.documentElement.scrollWidth - window.innerWidth;
    /** A frame that scrolls hides what is inside, except a part that is positioned outside it. */
    const isFramed = (element: Element): boolean => {
      for (let at: Element | null = element; at && at !== document.body;) {
        const { position } = getComputedStyle(at);
        at =
          position === 'absolute' && at instanceof HTMLElement ? at.offsetParent : at.parentElement;
        if (at && at !== document.body && getComputedStyle(at).overflowX !== 'visible') return true;
      }
      return false;
    };
    let widest = { right: window.innerWidth, name: 'nothing found' };
    const consider = (element: Element, right: number, what: string) => {
      if (right <= widest.right || isFramed(element)) return;
      const id = element.id ? `#${element.id}` : '';
      const classes = [...element.classList].map((name) => `.${name}`).join('');
      const text = element.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
      widest = { right, name: `${what}${element.tagName.toLowerCase()}${id}${classes} "${text}"` };
    };
    for (const element of document.body.querySelectorAll('*')) {
      consider(element, element.getBoundingClientRect().right, '');
      // Text can reach beyond the box of its element.
      for (const node of element.childNodes) {
        if (!(node instanceof Text)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        consider(element, range.getBoundingClientRect().right, 'text in ');
      }
    }
    return {
      px,
      widest: `${widest.name} ends at ${widest.right.toFixed(1)} of ${String(window.innerWidth)} px`,
    };
  });

/** The text spacing that WCAG 1.4.12 requires pages to allow. It also stands in for wider fonts. */
const setWideText = (page: Page, isWide: boolean) =>
  page.evaluate((wide) => {
    const sheet = new CSSStyleSheet();
    if (wide) sheet.replaceSync('* { letter-spacing: 0.12em; word-spacing: 0.16em; }');
    document.adoptedStyleSheets = [sheet];
  }, isWide);

export async function expectToFit(page: Page): Promise<void> {
  const path = new URL(page.url()).pathname;
  for (const text of ['normal', 'wide']) {
    await setWideText(page, text === 'wide');
    const { px, widest } = await overflowOn(page);
    expect(
      px,
      `${path} with ${text} text is ${String(px)} px wider than the window. ${widest}`,
    ).toBeLessThanOrEqual(0);
  }
  await setWideText(page, false);
}
