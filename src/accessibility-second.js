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
const puppeteer = require('puppeteer');
const { chromium } = require('playwright');

let browser = null;

/** Runs pa11y over one screen with the session the run already has. */
async function secondOpinion(page, address, settings) {
  let result = null;
  let secondPage = null;

  try {
    // pa11y is given a page of our own rather than told to open its own. A
    // cookie put in a header reaches the first request and nothing after it,
    // so the stylesheets of a site that guards them come back refused and the
    // screen is read without its own colours and layout: findings about
    // contrast and structure that describe a page nobody will ever see.
    if (!browser) {
      browser = await puppeteer.launch({
        executablePath: chromium.executablePath(),
        args: ['--no-sandbox'],
      });
    }

    secondPage = await browser.newPage();

    const cookies = await page.context().cookies(address).catch(() => []);

    if (cookies.length > 0) {
      await secondPage.setCookie(...cookies.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
      })));
    }

    result = await pa11y(address, {
      standard: 'WCAG2AA',
      timeout: 45000,
      browser: browser,
      page: secondPage,
      log: { debug() {}, error() {}, info() {} },
    });
  } catch (error) {
    return [{ screen: address, type: 'unavailable', detail: `pa11y did not run: ${String(error.message).slice(0, 110)}` }];
  } finally {
    if (secondPage) {
      await secondPage.close().catch(() => {});
    }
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

  return findings;
}

/** Closes the second browser once the run has no more screens for it. */
async function closeSecond() {
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
}

module.exports = { secondOpinion, closeSecond };
