/**
 * The browser the whole run shares, and the way in.
 *
 * One browser, one signed in window: every part of the run works on the same
 * screens the office would see, in the same order, so a finding can be traced
 * back to a page rather than to a fresh session nobody has.
 */

'use strict';

const { chromium } = require('playwright');

/** Opens the browser and signs in if the project said how. */
async function openBrowser(settings) {
  const browser = await chromium.launch({ headless: settings.headed !== true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();

  page.setDefaultTimeout(45000);
  page.setDefaultNavigationTimeout(45000);

  const events = [];

  page.on('pageerror', (error) => events.push({ type: 'script', detail: String(error).slice(0, 160) }));
  page.on('dialog', async (dialog) => {
    events.push({ type: 'dialog', detail: dialog.message().slice(0, 120) });
    await dialog.dismiss().catch(() => {});
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().includes('favicon')) {
      events.push({ type: 'request', detail: `${response.status()} ${shortenUrl(response.url())}` });
    }
  });
  page.on('console', (line) => {
    if (line.type() === 'error') events.push({ type: 'console', detail: line.text().slice(0, 160) });
  });

  if (settings.login) {
    await signIn(page, settings);
  }

  return { browser, context, page, events };
}

/** Signs in the way the project described, and says so if it did not work. */
async function signIn(page, settings) {
  const { login } = settings;

  await goTo(page, login.address);

  await page.fill(login.usernameField || '#user_login', login.username);

  if (login.password) {
    await page.fill(login.passwordField || '#user_pass', login.password);
  }

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => {}),
    page.click(login.button || '#wp-submit'),
  ]);
  await page.waitForTimeout(1500);

  if (login.marker && !(await page.locator(login.marker).count())) {
    throw new Error(`Could not sign in: "${login.marker}" is not on the screen. Check the username and password.`);
  }
}

/** Opens an address, and tries again when the network drops one request. */
async function goTo(page, address) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(address, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);

      return true;
    } catch (error) {
      if (attempt === 3) {
        return false;
      }

      await page.waitForTimeout(2500);
    }
  }

  return false;
}

/** Everything the page complained about since it was last asked. */
function takeEvents(events) {
  const taken = events.slice();

  events.length = 0;

  return taken;
}

function shortenUrl(address) {
  return String(address).replace(/^https?:\/\/[^/]+/, '').slice(0, 70);
}

module.exports = { openBrowser, goTo, takeEvents };
