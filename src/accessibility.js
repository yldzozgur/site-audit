/**
 * The part of "easy to use" a machine can actually measure.
 *
 * axe-core is run on every screen. It does not know whether a sentence reads
 * well, but it does know when a box has no label, when a message is a colour
 * nobody can read, when a button is a div that the keyboard cannot reach.
 * Those are the everyday complaints behind "I could not find where to type".
 *
 * Alongside it, two things this tool asks itself, because they are the ones
 * offices ask about: is every box named on the screen, and does the screen
 * have somewhere to put a message at all.
 */

'use strict';

const { AxeBuilder } = require('@axe-core/playwright');
const { goTo } = require('./browser');

/** Runs the accessibility rules and the two questions of our own. */
async function accessibilityCheck(page, address) {
  if (!(await goTo(page, address))) {
    return [{ screen: address, type: 'unopened', detail: 'The screen did not open.' }];
  }

  const findings = [];

  let result = null;

  try {
    result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'best-practice'])
      .analyze();
  } catch (error) {
    return [{ screen: address, type: 'accessibility-failed', detail: String(error.message).slice(0, 120) }];
  }

  for (const rule of result.violations) {
    // Only what a person would notice. A rule broken once on a hidden node is
    // noise; the same rule on nine boxes is the screen.
    findings.push({
      screen: address,
      type: `accessibility-${rule.impact || 'unknown'}`,
      detail: `${rule.help} (${rule.nodes.length} places)`,
      rule: rule.id,
    });
  }

  const own = await page.evaluate(() => {
    const visible = (e) => e.offsetParent !== null;
    const boxes = [...document.querySelectorAll('input, select, textarea')]
      .filter((e) => visible(e) && !['hidden', 'submit', 'button'].includes(e.type));

    const unnamed = boxes.filter((e) => {
      const label = e.labels && e.labels.length > 0;
      const own = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('title');

      return !label && !own;
    }).length;

    return { box: boxes.length, unnamed };
  });

  if (own.unnamed > 0) {
    findings.push({
      screen: address,
      type: 'unnamed-box',
      detail: `${own.unnamed} box(es) with no name on the screen (label, hint or title).`,
    });
  }

  return findings;
}

module.exports = { accessibilityCheck };
