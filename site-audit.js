#!/usr/bin/env node

/**
 * site-audit: one command that goes through a site the way the people who will
 * use it do, including the ones having a bad day and the one trying to break
 * in, and writes down everything it finds.
 *
 *   site-audit example > site-audit.json   write a config to start from
 *   site-audit                             run every part against site-audit.json here
 *   site-audit careless accessibility      run only the parts named
 *   site-audit monkey                      the part that touches data, asked for by name
 *   site-audit --headed                    run with the browser window showing
 *   site-audit --compare                   say what closed and what is new since last run
 *   site-audit record <address>            record your own clicks as a Playwright test
 *
 * Nothing here is clever. Its whole value is that it is the same walk every
 * time, on every screen, in the same order, and that it says out loud where
 * the screen said nothing.
 */

'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const { readSettings, DEFAULTS, ORDER } = require('./src/settings');
const { openBrowser } = require('./src/browser');
const { findScreens } = require('./src/crawl');
const { carelessCheck } = require('./src/careless');
const { releaseMonkey } = require('./src/monkey');
const { accessibilityCheck } = require('./src/accessibility');
const { secondOpinion, closeSecond } = require('./src/accessibility-second');
const { measureSpeed } = require('./src/speed');
const { compareVisual } = require('./src/visual');
const { securityCheck } = require('./src/security');
const { knownHoles } = require('./src/known');
const { writeReport, previousReport, compareRuns, separateAccepted, INFORMATIONAL } = require('./src/report');

const EXAMPLE = {
  address: 'http://localhost:8080/panel',
  login: {
    address: 'http://localhost:8080/login',
    username: 'admin',
    password: '${AUDIT_PASSWORD}',
    usernameField: '#user_login',
    passwordField: '#user_pass',
    button: '#wp-submit',
    marker: '#adminmenu',
  },
  screens: ['/panel/students', '/panel/add-student'],
  neverOpen: ['logout', 'action=delete'],
  accepted: [
    { field: 'Password', reason: 'A password box takes any character, the only rule is length.' },
  ],
  sections: DEFAULTS.sections,
  speedMax: 3,
  monkeyDuration: 8000,
  report: 'audit-report',
};

/**
 * Findings that mean the run could not look, rather than that it looked and
 * found something. A screen one of these lands on is not compared with the
 * same screen from another run: nothing was seen there to compare.
 */
const COULD_NOT_CHECK = ['unavailable', 'unopened', 'accessibility-failed'];

/** What each part is, when the run reaches it. */
const RUNNERS = {
  accessibility: (t, screen, settings) => accessibilityCheck(t.page, screen, settings),
  accessibility2: (t, screen, settings) => secondOpinion(t.page, screen, settings),
  speed: (t, screen, settings) => measureSpeed(screen, settings),
  visual: (t, screen, settings) => compareVisual(t.page, screen, settings),
  careless: (t, screen, settings) => carelessCheck(t.page, screen, settings),
  monkey: (t, screen, settings) => releaseMonkey(t.page, screen, settings),
};

async function run() {
  const args = process.argv.slice(2);

  if (args.includes('example')) {
    process.stdout.write(`${JSON.stringify(EXAMPLE, null, 2)}\n`);

    return 0;
  }

  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(`${help()}\n`);

    return 0;
  }

  if (args[0] === 'record') {
    return record(args[1]);
  }

  let settings;

  try {
    settings = readSettings(process.cwd());
  } catch (error) {
    console.error(error.message);

    return 1;
  }

  // A name nobody recognises used to be dropped in silence, so "site-audit acessibility"
  // quietly ran everything, including the parts that take minutes.
  const names = args.filter((a) => !a.startsWith('-'));
  const unknown = names.filter((a) => !ORDER.some((b) => b.name === a));

  if (unknown.length > 0) {
    console.error(`Unknown section: ${unknown.join(', ')}`);
    console.error(`Sections: ${ORDER.map((b) => b.name).join(', ')}`);

    return 1;
  }

  if (names.length > 0) {
    settings.sections = names;
  }

  settings.headed = args.includes('--headed');
  settings.events = [];

  const compare = args.includes('--compare');
  const previous = compare ? previousReport(settings) : null;

  // Whatever order the project wrote its parts in, they run in ours: the ones
  // that only look before the one that presses things.
  const selected = ORDER.filter((section) => settings.sections.includes(section.name));

  if (selected.length === 0) {
    console.error('No section to run. Sections: ' + ORDER.map((b) => b.name).join(', '));

    return 1;
  }

  const startedAt = Date.now();
  const findings = [];

  console.log(`Audit starting: ${settings.address}`);
  console.log(`Order: ${selected.map((b) => b.name).join(' > ')}`);

  if (selected.some((b) => b.name === 'monkey')) {
    console.log('Careful: the monkey section sends forms and touches data. Have a backup first.');
  }

  let browser = null;
  const unopenedScreens = new Set();
  const checked = [];
  const unchecked = [];

  try {
    if (selected.some((b) => b.scope === 'screen')) {
      browser = await openBrowser(settings);
      settings.events = browser.events;

      const screens = await findScreens(browser.page, settings);

      console.log(`${screens.length} screen(s) to walk.`);

      for (const section of selected.filter((b) => b.scope === 'screen')) {
        console.log('');
        console.log(`== ${section.description}`);

        const sectionFindings = [];
        // Speed is the slow one, so it stops after the first few screens.
        const list = section.name === 'speed' ? screens.slice(0, settings.speedMax) : screens;

        for (const [index, screen] of list.entries()) {
          if (unopenedScreens.has(screen)) {
            continue;
          }

          const shortName = screen.replace(/^https?:\/\/[^/]+/, '') || '/';

          process.stdout.write(`   (${index + 1}/${list.length}) ${shortName}\n`);

          // One screen that throws used to take the run with it, and with it
          // every finding gathered so far. A screen that fails is one finding.
          let results = [];

          try {
            results = await RUNNERS[section.name](browser, screen, settings);
          } catch (error) {
            results = [{ screen, type: 'unavailable', detail: `${section.name} stopped early on this screen: ${String(error.message).slice(0, 110)}` }];
          }

          // A screen that will not open makes every later finding about it a
          // guess, so it is dropped from the rest of the run and said out loud.
          if (results.some((b) => b.type === 'unopened')) {
            unopenedScreens.add(screen);
            console.log(`   ! ${shortName} did not open and will be skipped in the remaining sections.`);
          }

          // What a part did on a screen is recorded, so a later run knows
          // whether something missing today was fixed or simply never looked
          // at. A part that fell over is not a part that found nothing.
          if (results.some((b) => COULD_NOT_CHECK.includes(b.type))) {
            unchecked.push(`${section.name}|${screen}`);
          } else {
            checked.push(`${section.name}|${screen}`);
          }

          sectionFindings.push(...results.map((b) => ({ ...b, section: section.name })));
        }

        const sectionNotes = sectionFindings.filter((b) => INFORMATIONAL.has(b.type)).length;

        console.log(`   ${sectionFindings.length - sectionNotes} finding(s)${sectionNotes > 0 ? `, ${sectionNotes} note(s)` : ''}.`);
        findings.push(...sectionFindings);
      }
    }
  } catch (error) {
    console.error(`The walk stopped early: ${error.message}`);
    findings.push({ screen: settings.address, type: 'unavailable', detail: `The walk stopped early: ${error.message}` });
  } finally {
    await closeSecond();

    if (browser) {
      await browser.close();
    }
  }

  for (const section of selected.filter((b) => b.scope === 'site')) {
    console.log('');
    console.log(`== ${section.description} (this can take minutes)`);

    const results = (section.name === 'security' ? securityCheck : knownHoles)(settings);

    if (results.some((b) => COULD_NOT_CHECK.includes(b.type))) {
      unchecked.push(`${section.name}|site`);
    } else {
      checked.push(`${section.name}|site`);
    }

    const siteNotes = results.filter((b) => INFORMATIONAL.has(b.type)).length;

    console.log(`   ${results.length - siteNotes} finding(s)${siteNotes > 0 ? `, ${siteNotes} note(s)` : ''}.`);
    findings.push(...results.map((b) => ({ ...b, section: section.name })));
  }

  settings.checked = checked;
  settings.unchecked = unchecked;

  // What the project has already answered for goes before the comparison, not
  // after it. Compared before, an accepted finding is missing from the report
  // it is compared against and reported as new on every run for ever.
  const { remaining, acceptances } = separateAccepted(findings, settings.accepted);
  const diff = previous ? compareRuns(previous, remaining, checked) : null;
  const { mdPath } = writeReport(remaining, settings, (Date.now() - startedAt) / 1000, diff, acceptances);
  const accepted = findings.length - remaining.length;

  console.log('');

  if (diff) {
    console.log(`Compared with the last run: ${diff.closed.length} closed, ${diff.opened.length} new.`);
  }

  if (unopenedScreens.size > 0) {
    console.log(`Screens that did not open: ${unopenedScreens.size}. Fix these first.`);
  }

  if (accepted > 0) {
    console.log(`${accepted} finding(s) accepted in site-audit.json with a reason.`);
  }

  const notes = remaining.filter((b) => INFORMATIONAL.has(b.type)).length;

  console.log(`${remaining.length - notes} finding(s)${notes > 0 ? `, ${notes} note(s)` : ''}. `
    + `Report: ${path.relative(process.cwd(), mdPath)}`);

  return 0;
}

/** Hands the keyboard over: your own clicks, written out as a test. */
function record(address) {
  if (!address) {
    console.error('An address is needed: site-audit record https://site/screen');

    return 1;
  }

  const child = spawnSync('npx', ['playwright', 'codegen', address], {
    stdio: 'inherit',
    cwd: __dirname,
  });

  return child.status === 0 ? 0 : 1;
}

function help() {
  return [
    'site-audit: tries a site from end to end, like a careless user and a malicious one.',
    '',
    '  site-audit example > site-audit.json   write an example config file',
    '  site-audit                             run every section in order',
    '  site-audit careless accessibility      run only the sections named',
    '  site-audit --compare                   what closed and what is new since the last run',
    '  site-audit --headed                    open the browser where you can see it',
    '  site-audit record <address>            record your own clicks as a test',
    '',
    'Sections, in the order they run:',
    ...ORDER.map((b) => `  ${b.name.padEnd(15)} ${b.description}`),
    '',
    'monkey touches data, so it never runs on its own and has to be asked for by name.',
  ].join('\n');
}

if (require.main === module) {
  run().then((code) => process.exit(code), (error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { run };
