#!/usr/bin/env node

/**
 * site-audit: one command that goes through a site the way the people who will
 * use it do, including the ones having a bad day and the one trying to break
 * in, and writes down everything it finds.
 *
 *   site-audit example > site-audit.json   write a config to start from
 *   site-audit                             run every part against site-audit.json here
 *   site-audit careless accessibility      run only the parts named
 *   site-audit --headed                    run with the browser window showing
 *
 * Nothing here is clever. Its whole value is that it is the same walk every
 * time, on every screen, and that it says out loud where the screen said
 * nothing.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { readSettings, DEFAULTS } = require('./src/settings');
const { openBrowser } = require('./src/browser');
const { findScreens } = require('./src/crawl');
const { carelessCheck } = require('./src/careless');
const { releaseMonkey } = require('./src/monkey');
const { accessibilityCheck } = require('./src/accessibility');
const { securityCheck } = require('./src/security');
const { writeReport } = require('./src/report');

const EXAMPLE = {
  address: 'http://localhost:8080/panel',
  login: {
    address: 'http://localhost:8080/login',
    username: 'admin',
    password: 'PASSWORD',
    usernameField: '#user_login',
    passwordField: '#user_pass',
    button: '#wp-submit',
    marker: '#adminmenu',
  },
  screens: ['/panel/students', '/panel/add-student'],
  neverOpen: ['logout', 'action=delete'],
  sections: ['careless', 'monkey', 'accessibility', 'security'],
  monkeyDuration: 8000,
  report: 'audit-report',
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

  let settings;

  try {
    settings = readSettings(process.cwd());
  } catch (error) {
    console.error(error.message);

    return 1;
  }

  const requested = args.filter((a) => DEFAULTS.sections.includes(a));

  if (requested.length > 0) {
    settings.sections = requested;
  }

  settings.headed = args.includes('--headed');
  settings.events = [];

  const startedAt = Date.now();
  const findings = [];

  console.log(`Audit starting: ${settings.address}`);

  let browser = null;

  try {
    browser = await openBrowser(settings);
    settings.events = browser.events;

    const screens = await findScreens(browser.page, settings);

    console.log(`${screens.length} screen(s) to walk.`);

    for (const [index, screen] of screens.entries()) {
      const shortName = screen.replace(/^https?:\/\/[^/]+/, '') || '/';

      console.log(`(${index + 1}/${screens.length}) ${shortName}`);

      if (settings.sections.includes('careless')) {
        findings.push(...await carelessCheck(browser.page, screen, settings));
      }

      if (settings.sections.includes('accessibility')) {
        findings.push(...await accessibilityCheck(browser.page, screen));
      }

      if (settings.sections.includes('monkey')) {
        findings.push(...await releaseMonkey(browser.page, screen, settings));
      }
    }
  } catch (error) {
    console.error(`The walk stopped early: ${error.message}`);
    findings.push({ screen: settings.address, type: 'unavailable', detail: `The walk stopped early: ${error.message}` });
  } finally {
    if (browser) {
      await browser.browser.close().catch(() => {});
    }
  }

  if (settings.sections.includes('security')) {
    console.log('The security scan (OWASP ZAP) is running, this can take a few minutes.');
    findings.push(...securityCheck(settings));
  }

  const { mdPath } = writeReport(findings, settings, (Date.now() - startedAt) / 1000);

  console.log('');
  console.log(`${findings.length} finding(s). Report: ${path.relative(process.cwd(), mdPath)}`);

  return 0;
}

function help() {
  return [
    'site-audit: tries a site from end to end, like a careless user and a malicious one.',
    '',
    '  site-audit example > site-audit.json   write an example config file',
    '  site-audit                             run every section',
    '  site-audit careless accessibility      run only the sections named',
    '  site-audit --headed                    open the browser where you can see it',
    '',
    'Sections:',
    '  careless       types silly and malicious values into every box and looks for a warning',
    '  monkey         clicks and types at random (gremlins.js), looks for script and server errors',
    '  accessibility  applies the accessibility and usability rules (axe-core)',
    '  security       runs a security scan with OWASP ZAP (needs Docker)',
  ].join('\n');
}

if (require.main === module) {
  run().then((code) => process.exit(code), (error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { run };
