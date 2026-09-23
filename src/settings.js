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

/** What a project has to say, and what it may leave out. */
const DEFAULTS = {
  // The address the walk starts at.
  address: '',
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
  // Which parts to run.
  sections: ['careless', 'monkey', 'accessibility', 'security'],
  // How long a monkey run lasts on one screen, in milliseconds.
  monkeyDuration: 8000,
  // Where the report is written.
  report: 'audit-report',
};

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

  settings.root = path.dirname(path.resolve(filePath));

  // A password in a file is a password in a repository one day. Written as
  // ${NAME} it is read from the environment instead, and a missing one is
  // said plainly rather than tried as a literal.
  if (settings.login) {
    for (const field of ['username', 'password']) {
      const value = settings.login[field];
      const found = typeof value === 'string' ? /^\$\{([A-Z0-9_]+)\}$/.exec(value) : null;

      if (!found) {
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

module.exports = { readSettings, DEFAULTS };
