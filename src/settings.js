/**
 * What the tool is pointed at, and what it is allowed to do there.
 *
 * Every project keeps its own site-audit.json beside its code. Nothing is
 * guessed: a run against the wrong site, or one that presses Delete on real
 * records, costs more than the run is worth.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { KEYS } = require('./report');

/** What a project has to say, and what it may leave out. */
const DEFAULTS = {
  // The address the walk starts at.
  address: '',
  // The address the site answers to from outside, for the two scanners that
  // look at it the way a stranger would. A site served on localhost writes
  // localhost into its own pages, and a scanner in a container following those
  // links reaches itself, so a project behind a tunnel gives that address here.
  publicAddress: '',
  // How to sign in, if the screens need it.
  login: null,
  // Screens to walk. Empty means: follow the links from the start address.
  screens: [],
  // How far to follow links when the list above is empty.
  depth: 1,
  // Addresses never to open, as plain text fragments.
  neverOpen: [],
  // Words on buttons this run must not press, whatever the screen calls them.
  neverPress: ['delete', 'remove', 'erase', 'discard', 'logout', 'log out', 'sign out'],
  // Which parts to run. The order they are written here is not the order they
  // run in; that is fixed, in ORDER below.
  sections: ['accessibility', 'accessibility2', 'speed', 'visual', 'careless', 'security', 'known'],
  // How long a monkey run lasts on one screen, in milliseconds.
  monkeyDuration: 8000,
  // Measuring speed costs about fifteen seconds a screen, so only the first
  // few are measured unless the project says otherwise.
  speedMax: 3,
  // How many minutes the security scans may take.
  securityMinutes: 5,
  knownMinutes: 8,
  // Where last run's pictures are kept.
  visualFolder: 'audit-visual',
  // Findings the project has looked at and decided are right, each with the
  // reason written down. They are not hidden: they are counted and their
  // reasons are printed, so the next person can disagree with them.
  accepted: [],
  // Where the report is written.
  report: 'audit-report',
};

/**
 * The order the parts run in, and what each one is allowed to touch.
 *
 * It goes from the parts that only look, through the ones that type without
 * sending, to the one that presses things. The reason is not tidiness: the
 * monkey changes what the site holds, so everything that reads the site as the
 * office left it has to have finished before it starts. The two security scans
 * come last because they take minutes rather than seconds.
 */
const ORDER = [
  { name: 'accessibility', scope: 'screen', description: 'Accessibility (axe-core)' },
  { name: 'accessibility2', scope: 'screen', description: 'Accessibility, second opinion (pa11y)' },
  { name: 'speed', scope: 'screen', description: 'Speed and scores (Lighthouse)' },
  { name: 'visual', scope: 'screen', description: 'Visual difference from the last run' },
  { name: 'careless', scope: 'screen', description: 'Careless and malicious input' },
  { name: 'monkey', scope: 'screen', description: 'Random clicking (gremlins.js), TOUCHES DATA' },
  { name: 'security', scope: 'site', description: 'Security scan (OWASP ZAP)' },
  { name: 'known', scope: 'site', description: 'Known holes (Nuclei)' },
];

/**
 * Reads the file, fills in what it does not say, and refuses what cannot work.
 *
 * @param {string} where path of the config file, or a folder holding one
 */
function readSettings(where) {
  const filePath = fs.existsSync(where) && fs.statSync(where).isDirectory()
    ? path.join(where, 'site-audit.json')
    : where;

  if (!fs.existsSync(filePath)) {
    throw new Error(`No config file: ${filePath}. For an example: site-audit example > site-audit.json`);
  }

  let parsed;

  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`${filePath} could not be read: ${error.message}`);
  }

  const settings = { ...DEFAULTS, ...parsed };

  if (!settings.address || !/^https?:\/\//.test(settings.address)) {
    throw new Error('"address" in site-audit.json has to be an address starting with http.');
  }

  if (settings.login && (!settings.login.address || !settings.login.username)) {
    throw new Error('If "login" is given it needs at least "address" and "username".');
  }

  // A part named in the file that nothing answers to used to be accepted in
  // silence, and the report then said it had run.
  const unknown = (settings.sections || []).filter((b) => !ORDER.some((s) => s.name === b));

  if (unknown.length > 0) {
    throw new Error(`Unknown section in site-audit.json: ${unknown.join(', ')}. `
      + `Sections: ${ORDER.map((s) => s.name).join(', ')}`);
  }

  if (settings.accepted === null || settings.accepted === undefined) {
    settings.accepted = [];
  }

  if (!Array.isArray(settings.accepted)) {
    throw new Error('"accepted" has to be a list: [ { "field": "...", "reason": "..." } ]');
  }

  for (const [index, entry] of settings.accepted.entries()) {
    const where = `"accepted" list, entry ${index + 1}`;

    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`${where} has to be an object: { "field": "...", "reason": "..." }`);
    }

    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      throw new Error(`${where} has no "reason". `
        + 'A finding can only be accepted with its reason written down.');
    }

    const unknownKeys = Object.keys(entry).filter((name) => name !== 'reason' && !KEYS.includes(name));

    // A key nobody recognises is a typo, and a typo means the line matches on
    // nothing at all, which quietly accepts every finding there is.
    if (unknownKeys.length > 0) {
      throw new Error(`${where} has an unknown key: ${unknownKeys.join(', ')}. `
        + `Allowed: ${KEYS.join(', ')}, reason`);
    }

    if (!KEYS.some((name) => entry[name] !== undefined)) {
      throw new Error(`${where} does not say what it accepts. `
        + `At least one is needed: ${KEYS.join(', ')}`);
    }
  }

  settings.root = path.dirname(path.resolve(filePath));

  // A password in a file is a password in a repository one day. Written as
  // ${NAME} it is read from the environment instead, and a missing one is
  // said plainly rather than tried as a literal.
  if (settings.login) {
    for (const field of ['username', 'password']) {
      const value = settings.login[field];

      if (typeof value !== 'string') {
        continue;
      }

      const found = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(value);

      if (!found) {
        // A password may hold a dollar and most do not mean anything by it.
        // What is refused is the shape somebody meant as a variable and got
        // slightly wrong, because sent as it stands it becomes a password in
        // the site's own record of who failed to sign in.
        if (/^\$[A-Za-z_][A-Za-z0-9_]*$/.test(value) || /\$\{/.test(value)) {
          throw new Error(`"${field}" is written like an environment variable but in the wrong form. The right form: ${'${NAME}'}`);
        }

        continue;
      }

      if (!process.env[found[1]]) {
        throw new Error(`${found[0]} is asked for but ${found[1]} is not set in the environment.`);
      }

      settings.login[field] = process.env[found[1]];
    }
  }

  return settings;
}

module.exports = { readSettings, DEFAULTS, ORDER };
