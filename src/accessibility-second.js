/**
 * The second opinion on the same screen.
 *
 * axe-core and HTML CodeSniffer, which is what pa11y runs, disagree often
 * enough to be worth both. One reads the page as a tree of roles, the other
 * reads it against the letter of the guideline, and each finds things the
 * other calls fine. Running only one of them is choosing which half to miss.
 *
 * pa11y brings its own browser, so the signed in session does not come with
 * it. The cookies of the run are handed over instead, otherwise every screen
 * behind the login would be scanned as the login page.
 */

'use strict';

const pa11y = require('pa11y');
const { chromium } = require('playwright');

/** Runs pa11y over one screen with the session the run already has. */
async function secondOpinion(page, address, settings) {
  let result = null;

  try {
    result = await pa11y(address, {
      standard: 'WCAG2AA',
      timeout: 45000,
      headers: { Cookie: await cookieText(page, address) },
      chromeLaunchConfig: {
        executablePath: chromium.executablePath(),
        args: ['--no-sandbox'],
      },
      log: { debug() {}, error() {}, info() {} },
    });
  } catch (error) {
    return [{ screen: address, type: 'unavailable', detail: `pa11y did not run: ${String(error.message).slice(0, 110)}` }];
  }

  const findings = [];
  const collected = new Map();

  for (const issue of result.issues) {
    if (issue.type !== 'error') {
      continue;
    }

    // The same rule broken on nine boxes is one line about the screen, not
    // nine lines about nodes nobody will look up.
    const key = issue.code;

    if (!collected.has(key)) {
      collected.set(key, { message: issue.message, count: 0 });
    }

    collected.get(key).count += 1;
  }

  for (const [code, { message, count }] of collected) {
    findings.push({
      screen: address,
      type: 'accessibility-second',
      detail: `${message} (${count} places)`,
      rule: code,
    });
  }

  if (settings.events) {
    settings.events.length = 0;
  }

  return findings;
}

/** The run's cookies, written the way a request header wants them. */
async function cookieText(page, address) {
  const cookies = await page.context().cookies(address).catch(() => []);

  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

module.exports = { secondOpinion };
