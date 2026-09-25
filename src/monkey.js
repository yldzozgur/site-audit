/**
 * The monkey: clicks anywhere, types anything, scrolls, and does it fast.
 *
 * gremlins.js is loaded into the page and let loose for a few seconds. What
 * the run watches is not the clicking but what the page does under it: a
 * script error, a request that comes back 500, a box the page cannot close.
 *
 * Buttons that delete things are covered first, because a monkey pressing
 * Delete on a real record is not a finding, it is an accident.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { goTo, takeEvents } = require('./browser');

const GREMLINS = path.join(__dirname, '..', 'node_modules', 'gremlins.js', 'dist', 'gremlins.min.js');

/** Whether the monkey can run at all on this machine. */
function hasMonkey() {
  return fs.existsSync(GREMLINS);
}

/** Lets the monkey loose on one screen and reports what broke. */
async function releaseMonkey(page, address, settings) {
  if (!hasMonkey()) {
    return [{ screen: address, type: 'unavailable', detail: 'gremlins.js is not installed, the monkey section was skipped.' }];
  }

  if (!(await goTo(page, address))) {
    return [{ screen: address, type: 'unopened', detail: 'The screen did not open.' }];
  }

  takeEvents(settings.events || []);

  // Anything that removes a record, or signs the run out, is taken out of the
  // page first. The monkey cannot be told what not to press.
  const removed = await page.evaluate((words) => {
    const dangerous = [...document.querySelectorAll('a, button, input[type=submit]')]
      .filter((e) => {
        const text = `${e.innerText || e.value || ''} ${e.title || ''} ${e.className || ''}`.toLowerCase();

        return words.some((word) => text.includes(word));
      });

    dangerous.forEach((e) => e.remove());

    return dangerous.length;
  }, settings.neverPress);

  // A link takes the monkey to another screen and the run loses the page it
  // was watching. Other screens get their own turn, so links stay put.
  await page.evaluate(() => {
    document.addEventListener('click', (event) => {
      const link = event.target.closest && event.target.closest('a[href]');

      const destination = link ? link.getAttribute('href') : '';

      // Not a link that does its work in place: one starting with # stays on
      // the screen, and one starting with javascript: is a button somebody
      // wrote as a link. Stopping those would hide exactly what the monkey is
      // here to press.
      if (link && !destination.startsWith('#') && !/^javascript:/i.test(destination)) {
        event.preventDefault();
      }
    }, true);
  });

  await page.addScriptTag({ path: GREMLINS });

  // A form the monkey sends still reloads the page. What the server said is
  // already in the events; the script errors of the old page are gone with it.
  const finished = await page.evaluate((duration) => new Promise((finish) => {
    window.__auditErrors = [];

    const previousHandler = window.onerror;

    window.onerror = function (message) {
      window.__auditErrors.push(String(message).slice(0, 160));

      return previousHandler ? previousHandler.apply(this, arguments) : false;
    };

    window.gremlins.createHorde({
      species: [
        window.gremlins.species.clicker(),
        window.gremlins.species.toucher(),
        window.gremlins.species.formFiller(),
        window.gremlins.species.scroller(),
        window.gremlins.species.typer(),
      ],
      mogwais: [window.gremlins.mogwais.alert()],
      strategies: [window.gremlins.strategies.distribution({ delay: 20 })],
    }).unleash().then(finish, finish);

    setTimeout(finish, duration);
  }), settings.monkeyDuration).then(() => true, (error) => {
    if (/context was destroyed|navigat/i.test(error.message)) {
      return false;
    }

    throw error;
  });

  // The wait below is what actually gives the new page time to arrive: asked
  // this early, the browser is still on the old document and answers for that
  // one. It costs nothing and it is one less thing to be surprised by.
  if (!finished) {
    await page.waitForLoadState('load').catch(() => {});
  }

  await page.waitForTimeout(1500);

  const pageErrors = await page.evaluate(() => window.__auditErrors || []).catch(() => []);
  const findings = [];

  for (const error of pageErrors) {
    findings.push({ screen: address, type: 'monkey-script', detail: error });
  }

  for (const event of takeEvents(settings.events || [])) {
    // A request the monkey made up is not the site's fault; a 500 is.
    if (event.type === 'request' && /^40[034]/.test(event.detail)) {
      continue;
    }

    findings.push({ screen: address, type: `monkey-${event.type}`, detail: event.detail });
  }

  // Said on the way past rather than written into the report. It is the run
  // telling you what it did to keep the office's records safe, and twenty four
  // lines of it read like twenty four things wrong with the site.
  if (removed > 0) {
    process.stdout.write(`      ${removed} delete or sign out button(s) were taken off the page before the monkey.\n`);
  }

  return findings;
}

module.exports = { releaseMonkey, hasMonkey };
