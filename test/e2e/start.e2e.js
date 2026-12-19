// v2.0.1: the start screen until a folder is open, the brand link, and the light-by-default theme.
// These change no served files, so they also run against the live site (E2E_URL).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { LIVE, startSite, launch, open, openFolder, shot } from './helpers.js';

let browser, site, URL_;
before(async () => {
  browser = await launch();
  if (LIVE) URL_ = process.env.E2E_URL;
  else { site = await startSite(); URL_ = site.url; }
});
after(async () => { await browser?.close(); site?.close(); });

const startShown = async (page) => {
  await page.getByRole('heading', { name: 'Mill Management Software' }).waitFor();
  assert.equal(await page.locator('#start').isVisible(), true, 'start screen');
  assert.equal(await page.locator('#pageTabs').isVisible(), false, 'no tabs');
  assert.equal(await page.getByRole('form', { name: 'Wheat bought' }).count(), 0, 'no forms');
  assert.equal(await page.locator('[data-page-pane]:visible').count(), 0, 'no pages');
};

test('a fresh visit shows only the start screen; choosing a folder shows Entries', async () => {
  const { ctx, page } = await open(browser, URL_, {});
  await startShown(page);
  assert.match(await page.locator('#start').textContent(), /kept as CSV files in a folder on this PC/);
  assert.equal(await page.getByRole('button', { name: /^Continue with/ }).isVisible(), false);
  await shot(page, 'v2.0.1-start.png');
  await openFolder(page);
  assert.equal(await page.locator('#pageTabs').isVisible(), true);
  assert.equal(await page.locator('#page-entries').isVisible(), true);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('reload with a remembered folder shows Continue, even when the browser kept the permission', async () => {
  const { ctx, page } = await open(browser, URL_, {}, { alwaysGranted: true });
  await openFolder(page);
  await page.reload();
  await startShown(page);
  await page.getByRole('button', { name: 'Choose a different folder' }).waitFor();
  await page.getByRole('button', { name: 'Continue with Mill data' }).click();
  await page.getByRole('form', { name: 'Wheat bought' }).waitFor();
  assert.equal(await page.locator('#pageTabs').isVisible(), true);
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('the brand goes to Entries from History and Settings without leaving the page; on the start screen it stays there', async () => {
  const { ctx, page } = await open(browser, URL_, {});
  const brand = page.getByRole('link', { name: 'Mill Management Software' });
  await brand.click();
  await startShown(page);
  await openFolder(page);
  await page.evaluate(() => { window.__samePage = true; });
  for (const tab of ['History', 'Settings']) {
    await page.getByRole('tab', { name: tab }).click();
    assert.equal(await page.locator('#page-entries').isVisible(), false);
    await brand.click();
    await page.locator('#page-entries').waitFor({ state: 'visible' });
    assert.equal(new URL(page.url()).hash, '#entries');
    assert.equal(await page.getByRole('tab', { name: 'Entries' }).getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => window.__samePage), true, `${tab}: no page load`);
  }
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('the theme is light even when the computer prefers dark; a chosen dark theme is kept after a reload', async () => {
  const { ctx, page } = await open(browser, URL_, {}, { colorScheme: 'dark' });
  await startShown(page);
  const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-bs-theme'));
  assert.equal(await theme(), 'light');
  await page.locator('#themeBtn').click();
  assert.equal(await theme(), 'dark');
  await page.reload();
  await startShown(page);
  assert.equal(await theme(), 'dark');
  await page.locator('#themeBtn').click();
  await page.reload();
  await startShown(page);
  assert.equal(await theme(), 'light');
  assert.deepEqual(page.errors, []);
  await ctx.close();
});
