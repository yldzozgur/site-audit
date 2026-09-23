/**
 * How the screen behaves on the day the office is in a hurry.
 *
 * Lighthouse opens the screen the way a browser does and measures what the
 * person waiting actually feels: when the first thing appears, when the page
 * stops moving under the cursor, how much of the wait is the site's own doing.
 * It scores four things, and a score is only useful as a number to beat next
 * month, so the score goes in the report whether it is good or bad.
 *
 * It runs in the browser this run already opened, through the debugging port,
 * so the screens behind the login are measured as the office sees them and not
 * as a login page.
 */

'use strict';

/**
 * Categories worth reporting, and the score below which somebody should look.
 *
 * Accessibility is not among them although Lighthouse offers it: two tools in
 * this run already read the screen for that, with more rules, and a report
 * that says 100 out of 100 beside nine failures of its own is a report nobody
 * trusts. Search engine score is asked for only when the screens are public,
 * because a panel behind a login is not meant to be found.
 */
const CATEGORIES = [
  ['performance', 'Speed', 0.7],
  ['best-practices', 'Best practices', 0.9],
];

const PUBLIC_ONLY = ['seo', 'Search engine', 0.8];

/** Measures one screen and says what came out. */
async function measureSpeed(address, settings) {
  const toMeasure = settings.login ? CATEGORIES : [...CATEGORIES, PUBLIC_ONLY];

  if (!settings.cdpPort) {
    return [{ screen: address, type: 'unavailable', detail: 'The browser debugging port did not open, the speed section was skipped.' }];
  }

  let result = null;

  try {
    const { default: lighthouse } = await import('lighthouse');

    result = await lighthouse(address, {
      port: settings.cdpPort,
      output: 'json',
      logLevel: 'silent',
      disableStorageReset: true,
      onlyCategories: toMeasure.map(([name]) => name),
    }, {
      extends: 'lighthouse:default',
      settings: {
        // A panel the office opens on a desk is not a phone on a bad signal,
        // and measuring it as one produces a number nobody can act on.
        formFactor: 'desktop',
        screenEmulation: { disabled: true },
        throttlingMethod: 'provided',
      },
    });
  } catch (error) {
    return [{ screen: address, type: 'unavailable', detail: `Lighthouse did not run: ${String(error.message).slice(0, 110)}` }];
  }

  if (!result || !result.lhr || !result.lhr.categories) {
    return [{ screen: address, type: 'unavailable', detail: 'Lighthouse did not give a readable result.' }];
  }

  const findings = [];

  for (const [name, title, threshold] of toMeasure) {
    const section = result.lhr.categories[name];

    if (!section || section.score === null) {
      continue;
    }

    const score = Math.round(section.score * 100);

    if (section.score >= threshold) {
      findings.push({ screen: address, type: 'score', detail: `${title}: ${score}/100`, field: name });

      continue;
    }

    findings.push({
      screen: address,
      type: 'score-low',
      detail: `${title} score is ${score}/100, expected at least ${Math.round(threshold * 100)}.`,
      field: name,
    });
  }

  // One number the office understands: how long until the screen stops moving.
  // Lighthouse follows redirects without saying so. A screen that answers the
  // login page was not measured, and its score belongs to that page.
  const reached = result.lhr.finalDisplayedUrl || result.lhr.finalUrl || '';

  if (reached && !sameScreen(address, reached)) {
    return [{
      screen: address,
      type: 'unavailable',
      detail: `This screen could not be measured, the browser went to ${normalized(reached)} instead.`,
    }];
  }

  const wait = result.lhr.audits && result.lhr.audits.interactive;

  if (wait && typeof wait.numericValue === 'number' && wait.numericValue > 5000) {
    findings.push({
      screen: address,
      type: 'score-low',
      detail: `The screen takes ${(wait.numericValue / 1000).toFixed(1)} seconds to become usable.`,
      field: 'interactive',
    });
  }

  return findings;
}

/**
 * Whether the browser ended up on the screen it was sent to.
 *
 * Not the same address: a screen that saves something and comes back adds a
 * word of its own to the end, and that is the same screen. What matters is
 * that the path is the same and that nothing asked for was dropped or
 * changed on the way, which is what a redirect to a login page does.
 */
function sameScreen(requested, reached) {
  try {
    const a = new URL(requested);
    const b = new URL(reached);

    if (`${a.origin}${a.pathname.replace(/\/+$/, '')}` !== `${b.origin}${b.pathname.replace(/\/+$/, '')}`) {
      return false;
    }

    for (const [name, value] of a.searchParams) {
      if (b.searchParams.get(name) !== value) {
        return false;
      }
    }

    return true;
  } catch {
    return normalized(requested) === normalized(reached);
  }
}

/**
 * An address as the comparison needs it, so a redirect is seen as one.
 *
 * The question this answers is whether the screen measured is the screen
 * asked for. On a panel where every screen is one file and a question mark,
 * dropping the question would make every screen look like every other, and a
 * measurement of the login page would pass as the page it was sent from.
 * A trailing slash is not a different screen, and nor is the order of the
 * things after the question mark.
 */
function normalized(address) {
  try {
    const parsed = new URL(address);
    const urlPath = parsed.pathname.replace(/\/+$/, '');
    const query = [...parsed.searchParams.entries()].sort().map(([a, b]) => `${a}=${b}`).join('&');

    return `${parsed.origin}${urlPath}${query ? `?${query}` : ''}`;
  } catch {
    return address;
  }
}

module.exports = { measureSpeed };
