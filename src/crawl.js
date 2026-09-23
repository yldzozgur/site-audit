/**
 * Which screens the run is about.
 *
 * A project can name them, and most should: a named list is the same list
 * tomorrow, so two runs can be compared. When it names none, the links on the
 * first page are followed, once, which is enough to find the screens a menu
 * offers without wandering into the whole internet.
 */

'use strict';

const { goTo } = require('./browser');

/** The screens to walk, as full addresses. */
async function findScreens(page, settings) {
  if (settings.screens.length > 0) {
    return settings.screens
      .map((screen) => (/^https?:\/\//.test(screen) ? screen : new URL(screen, settings.address).toString()))
      .filter((screen) => !isSkipped(screen, settings));
  }

  const found = new Set([settings.address]);
  let queue = [settings.address];

  for (let level = 0; level < Math.max(1, settings.depth); level += 1) {
    const next = [];

    for (const address of queue) {
      if (!(await goTo(page, address))) {
        continue;
      }

      const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')]
        .filter((a) => a.offsetParent !== null)
        .map((a) => a.href));

      for (const link of links) {
        if (!sameSite(link, settings.address) || isSkipped(link, settings)) {
          continue;
        }

        const clean = link.split('#')[0];

        if (!found.has(clean)) {
          found.add(clean);
          next.push(clean);
        }
      }
    }

    queue = next;
  }

  return [...found];
}

/** Whether an address belongs to the site under test. */
function sameSite(address, root) {
  try {
    return new URL(address).host === new URL(root).host;
  } catch {
    return false;
  }
}

/** Whether the project asked for this address to be left alone. */
function isSkipped(address, settings) {
  return settings.neverOpen.some((fragment) => address.includes(fragment));
}

module.exports = { findScreens, isSkipped };
