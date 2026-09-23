/**
 * What the screen looked like last time, beside what it looks like now.
 *
 * Nothing here knows what a screen should look like. It knows what it looked
 * like on the run before, which is the question actually worth asking after a
 * change: did anything move that nobody meant to move. A stylesheet loaded in
 * the wrong order, a column that now wraps, a button pushed under the fold,
 * none of these fail a test and all of them reach the office as "it looks
 * broken".
 *
 * The first run has nothing to compare against, so it takes the reference and
 * says so. From the second run on, the difference is measured and written as a
 * picture with the changed pixels marked.
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const { goTo } = require('./browser');

/** Takes this run's picture of one screen and compares it with the last one. */
async function compareVisual(page, address, settings) {
  const folder = path.resolve(settings.root, settings.visualFolder || 'audit-visual');

  keepPrivate(folder);

  if (!(await goTo(page, address))) {
    return [{ screen: address, type: 'unopened', detail: 'The screen did not open.' }];
  }

  const name = nameFor(address, settings.address);
  const previousPath = path.join(folder, `${name}.png`);
  const screenshot = await page.screenshot({ fullPage: true });

  if (!fs.existsSync(previousPath)) {
    fs.writeFileSync(previousPath, screenshot);

    return [{ screen: address, type: 'note', detail: 'The first picture was taken to compare against, so there is no comparison in this run.' }];
  }

  const { default: pixelmatch } = await import('pixelmatch');

  const previous = PNG.sync.read(fs.readFileSync(previousPath));
  const current = PNG.sync.read(screenshot);

  if (previous.width !== current.width || previous.height !== current.height) {
    fs.writeFileSync(previousPath, screenshot);

    return [{
      screen: address,
      type: 'visual-changed',
      rule: 'size',
      detail: `The size of the screen changed: ${previous.width}x${previous.height} before, ${current.width}x${current.height} now.`,
    }];
  }

  const diff = new PNG({ width: previous.width, height: previous.height });
  const changed = pixelmatch(previous.data, current.data, diff.data, previous.width, previous.height, { threshold: 0.12 });
  const ratio = changed / (previous.width * previous.height);

  // A cursor blinking and a clock ticking move pixels too. Below a thousandth
  // of the screen nobody would call it a change.
  if (ratio < 0.001) {
    return [];
  }

  const diffPath = path.join(folder, `${name}-diff.png`);

  fs.writeFileSync(diffPath, PNG.sync.write(diff));
  fs.writeFileSync(previousPath, screenshot);

  return [{
    screen: address,
    type: 'visual-changed',
    rule: 'ratio',
    detail: `The screen is ${(ratio * 100).toFixed(1)} per cent different from the last run. Diff picture: ${path.basename(diffPath)}`,
  }];
}

/**
 * A folder the project will not accidentally publish.
 *
 * These are full page pictures of screens somebody had to sign in to see, so
 * they carry real names, real addresses, real records. A project where
 * somebody types `git add .` would commit them. The folder says on its own
 * that it stays out.
 */
function keepPrivate(folder) {
  fs.mkdirSync(folder, { recursive: true });

  const filePath = path.join(folder, '.gitignore');

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '*\n');
  }
}

/**
 * A file name a person can recognise, out of an address.
 *
 * Two addresses can wear down to the same readable name once the punctuation
 * is gone, and then one screen is compared against a picture of another. The
 * short mark of the whole address keeps them apart.
 */
function nameFor(address, root) {
  let text = address;

  try {
    text = address.replace(new URL(root).origin, '');
  } catch {
    text = address;
  }

  const readable = text.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'home';
  const marker = crypto.createHash('sha1').update(address).digest('hex').slice(0, 8);

  return `${readable}-${marker}`;
}

module.exports = { compareVisual };
