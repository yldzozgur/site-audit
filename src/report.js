/**
 * One report, in the order somebody would read it.
 *
 * Findings are grouped by what they mean rather than by which part found
 * them: a person reading this wants to know what to fix first, not which
 * library spoke. The heaviest go at the top, the noise goes at the bottom,
 * and the counts are said in plain words.
 */

'use strict';

const fs = require('fs');
const path = require('path');

/** What each kind of finding means, and how heavy it is. */
const SEVERITY = {
  'security-high': [1, 'Security: high'],
  'known-high': [1, 'Known hole: high'],
  'monkey-script': [2, 'Script error under random clicking'],
  'monkey-request': [2, 'Server error under random clicking'],
  script: [2, 'Script error on the screen'],
  request: [2, 'Server error'],
  console: [3, 'Error in the browser console'],
  'security-low': [3, 'Security: low'],
  'known-low': [3, 'Known hole: low'],
  'accessibility-critical': [3, 'Accessibility: critical'],
  'accessibility-serious': [4, 'Accessibility: serious'],
  'unnamed-box': [4, 'Box with no name'],
  'visual-changed': [4, 'Screen differs from the last run'],
  'no-warning': [5, 'No warning about a bad value'],
  'score-low': [5, 'Score below what is expected'],
  'accessibility-second': [6, 'Accessibility: second opinion (pa11y)'],
  'accessibility-moderate': [6, 'Accessibility: moderate'],
  'accessibility-minor': [7, 'Accessibility: minor'],
  dialog: [7, 'Browser dialog'],
  score: [8, 'Scores'],
  'accessibility-failed': [8, 'Section that could not run'],
  unopened: [2, 'Screen did not open'],
  unavailable: [8, 'Section that could not run'],
  note: [9, 'Note'],
};

/**
 * Findings whose words carry a measurement rather than a fact.
 *
 * A score of 63 is 64 the next time, a screen 2.3 per cent different is 2.4,
 * and neither is a different finding. For these the words are left out of what
 * makes a finding itself; what it is about is in the type, the screen and the
 * field.
 */
const MEASUREMENTS = new Set(['score', 'score-low', 'visual-changed']);

/** Findings that say something happened rather than that something is wrong. */
const INFORMATIONAL = new Set(['note']);

/** What a finding is, for the purpose of saying it is the same one as last time. */
function identity(finding) {
  // A score drifts by a point between two runs of the same unchanged screen.
  // Counting that as one finding closed and one opened would make the
  // comparison useless, so a score is known by what it measures, not its value.
  // A score drifts by a point, and a rule broken "in 9 places" becomes 10 when
  // a row is added to a table. Those two numbers are dropped, and no others:
  // blanking every digit would make three bad values typed into one box read
  // as one finding, and two of the three would disappear from both runs.
  const text = MEASUREMENTS.has(finding.type) ? '' : String(finding.detail)
    .replace(/\(\d+ places\)/, '(N places)')
    .replace(/\(\d+ times\)/, '(N times)');

  return [finding.type, finding.screen, finding.field || '', finding.rule || '', finding.attempt || '', text].join('|');
}

/** The findings of the newest report already in the folder, or nothing. */
function previousReport(settings) {
  const folder = path.resolve(settings.root, settings.report);

  if (!fs.existsSync(folder)) {
    return null;
  }

  // By when the file was written rather than by its name. The name is a time
  // too, but the clock it was written by has changed once already, and a name
  // from the old one sorts after a newer one, which silently compared a run
  // against something older than the one before it.
  const files = fs.readdirSync(folder)
    .filter((d) => d.endsWith('.json'))
    .map((d) => ({ name: d, writtenAt: fs.statSync(path.join(folder, d)).mtimeMs }))
    .sort((a, b) => a.writtenAt - b.writtenAt)
    .map((d) => d.name);

  if (files.length === 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(folder, files[files.length - 1]), 'utf8'));

    return {
      file: files[files.length - 1],
      findings: parsed.findings || [],
      checked: parsed.checked || null,
    };
  } catch {
    return null;
  }
}

/**
 * What closed and what is new since the run before.
 *
 * On the second round of fixing, the number of findings tells nobody anything:
 * twelve closed and two opened also reads as ten fewer. Both lists are said.
 */
function compareRuns(previous, current, checked) {
  // Comparing a run of two parts with a run of eight would report the six that
  // did not run as fixed, and so would a part that fell over, or a screen that
  // did not open today. What is compared is exactly what both runs looked at:
  // this part, on this screen, finishing both times.
  if (!previous.checked) {
    return null;
  }

  const shared = new Set(previous.checked.filter((place) => checked.includes(place)));
  const isComparable = (finding) => {
    // A note is the run telling you what it did, not the site telling you
    // something is wrong. "The first picture was taken" is not a finding that
    // can close, and counting it as one puts a number on the line that says
    // what was fixed.
    if (INFORMATIONAL.has(finding.type)) {
      return false;
    }

    const section = sectionOf(finding);
    const where = ['security', 'known'].includes(section) ? 'site' : finding.screen;

    return shared.has(`${section}|${where}`);
  };

  const previousFindings = new Map(previous.findings.filter(isComparable).map((b) => [identity(b), b]));
  const currentFindings = new Map(current.filter(isComparable).map((b) => [identity(b), b]));

  const skippedCounts = new Map();

  for (const place of [...new Set([...previous.checked, ...checked])]) {
    if (shared.has(place)) {
      continue;
    }

    const name = place.split('|')[0];

    skippedCounts.set(name, (skippedCounts.get(name) || 0) + 1);
  }

  const notCompared = [...skippedCounts.entries()].map(([name, count]) => (count > 1 ? `${name} (${count} screens)` : name));

  return {
    file: previous.file,
    notCompared,
    closed: [...previousFindings.entries()].filter(([k]) => !currentFindings.has(k)).map(([, b]) => b),
    opened: [...currentFindings.entries()].filter(([k]) => !previousFindings.has(k)).map(([, b]) => b),
  };
}

/** Which part of the run a finding came from. */
function sectionOf(finding) {
  if (finding.section) {
    return finding.section;
  }

  const type = finding.type || '';

  if (type === 'accessibility-second') return 'accessibility2';
  if (type.startsWith('accessibility')) return 'accessibility';
  if (type.startsWith('score')) return 'speed';
  if (type.startsWith('visual')) return 'visual';
  if (type === 'no-warning') return 'careless';
  if (type.startsWith('monkey')) return 'monkey';
  if (type.startsWith('security')) return 'security';
  if (type.startsWith('known')) return 'known';

  // A screen that would not open, a part that could not run, a note: these
  // belong to whichever part met them, so they are never called closed.
  return '';
}

/** What a line in the accepted list may be about. */
const KEYS = ['type', 'screen', 'field', 'attempt', 'rule'];

/**
 * Whether the project has already looked at this one and said why it is right.
 *
 * Every part given has to match. A line with only a value named covers that
 * value everywhere; one that also names a box covers it in that box alone.
 */
function acceptedBy(finding, accepted) {
  return (accepted || []).find((entry) => KEYS.every(
    (field) => entry[field] === undefined || entry[field] === finding[field],
  )) || null;
}

/** Splits what was found from what the project has already answered for. */
function separateAccepted(findings, accepted) {
  const remaining = [];
  const acceptances = new Map();

  for (const finding of findings) {
    const entry = acceptedBy(finding, accepted);

    if (!entry) {
      remaining.push(finding);

      continue;
    }

    if (!acceptances.has(entry.reason)) {
      acceptances.set(entry.reason, 0);
    }

    acceptances.set(entry.reason, acceptances.get(entry.reason) + 1);
  }

  return { remaining, acceptances };
}

/** Writes the report next to the project and says where it went. */
function writeReport(findings, settings, elapsedSeconds, diff = null, acceptances = null) {
  const folder = path.resolve(settings.root, settings.report);

  fs.mkdirSync(folder, { recursive: true });

  // The report names screens and quotes what is on them, so it stays out of
  // the project's history the same way the pictures do.
  if (!fs.existsSync(path.join(folder, '.gitignore'))) {
    fs.writeFileSync(path.join(folder, '.gitignore'), '*\n');
  }

  const stamp = timestamp().replace(/[: ]/g, '-');
  const mdPath = path.join(folder, `audit-${stamp}.md`);
  const jsonPath = path.join(folder, `audit-${stamp}.json`);

  fs.writeFileSync(jsonPath, JSON.stringify({
    address: settings.address,
    sections: settings.sections,
    checked: settings.checked || [],
    unchecked: settings.unchecked || [],
    findings,
  }, null, 1));
  fs.writeFileSync(mdPath, render(findings, settings, elapsedSeconds, diff, acceptances));

  return { mdPath, jsonPath };
}

function render(findings, settings, elapsedSeconds, diff, acceptances) {
  const lines = [];

  lines.push(`# Audit report`);
  lines.push('');
  lines.push(`Address: ${settings.address}`);
  lines.push(`Date: ${timestamp()}`);
  lines.push(`Duration: ${Math.round(elapsedSeconds)} seconds`);
  // A note is the run saying what it did, not the site saying what is wrong.
  // Counted together they make a clean report look like a long list of faults.
  const notes = findings.filter((b) => INFORMATIONAL.has(b.type)).length;

  lines.push(`Findings: ${findings.length - notes}${notes > 0 ? `, notes: ${notes}` : ''}`);
  lines.push(`Sections: ${(settings.sections || []).join(', ')}`);
  lines.push('');

  if (acceptances && acceptances.size > 0) {
    const total = [...acceptances.values()].reduce((a, b) => a + b, 0);

    lines.push(`## Looked at and found right (${total})`);
    lines.push('');
    lines.push('These are accepted in site-audit.json, each with its reason. If you disagree with');
    lines.push('a reason, delete that line and the finding comes back.');
    lines.push('');
    lines.push('| Reason | How many |');
    lines.push('|---|---|');

    for (const [reason, count] of [...acceptances.entries()].sort((a, b) => b[1] - a[1])) {
      lines.push(`| ${reason} | ${count} |`);
    }

    lines.push('');
  }

  if (diff) {
    lines.push(`## Compared with the last run (${diff.file})`);
    lines.push('');
    lines.push(`Closed: ${diff.closed.length}, new: ${diff.opened.length}.`);

    if (diff.notCompared.length > 0) {
      lines.push('');
      lines.push(`Sections left out of the comparison because one of the two runs did not check them: ${diff.notCompared.join(', ')}.`);
    }
    lines.push('');

    if (diff.opened.length > 0) {
      lines.push('New ones:');

      for (const finding of diff.opened.slice(0, 25)) {
        lines.push(`- ${shortScreen(finding.screen, settings.address)}: ${finding.detail}`);
      }

      if (diff.opened.length > 25) {
        lines.push(`- ...and ${diff.opened.length - 25} more.`);
      }

      lines.push('');
    }
  }

  const groups = new Map();

  for (const finding of findings) {
    const [, name] = SEVERITY[finding.type] || [9, finding.type];

    if (!groups.has(name)) groups.set(name, []);

    groups.get(name).push(finding);
  }

  const sorted = [...groups.entries()].sort((a, b) => rank(a[1][0].type) - rank(b[1][0].type));

  lines.push('## Summary');
  lines.push('');
  lines.push('| What | How many |');
  lines.push('|---|---|');

  for (const [name, list] of sorted) {
    lines.push(`| ${name} | ${list.length} |`);
  }

  lines.push('');

  for (const [name, list] of sorted) {
    lines.push(`## ${name} (${list.length})`);
    lines.push('');

    // A long section read screen by screen is unreadable: the same broken rule
    // appears under twenty headings and nobody counts. What a person wants
    // first is which rule, and how much of the site it is on.
    if (list.length > 15) {
      lines.push(...byRule(list, settings));
    }

    const screens = new Map();

    for (const finding of list) {
      const shortPath = shortScreen(finding.screen, settings.address);

      if (!screens.has(shortPath)) screens.set(shortPath, []);

      screens.get(shortPath).push(finding);
    }

    for (const [screen, screenFindings] of screens) {
      lines.push(`### ${screen}`);
      lines.push('');

      // The same complaint about twelve values on one box is one line, not
      // twelve: a report nobody finishes reading is a report nobody acts on.
      const collected = new Map();

      for (const finding of screenFindings) {
        const key = finding.field ? `${finding.field}|${finding.detail.replace(/".*?"/, '"..."')}` : finding.detail;

        if (!collected.has(key)) collected.set(key, { example: finding, count: 0, attempts: [] });

        const bucket = collected.get(key);

        bucket.count += 1;

        if (finding.attempt) bucket.attempts.push(finding.attempt);
      }

      for (const { example, count, attempts } of collected.values()) {
        const suffix = attempts.length > 0 ? ` (${attempts.slice(0, 6).join(', ')}${attempts.length > 6 ? '...' : ''})` : '';

        lines.push(`- ${example.field ? `**${example.field}**: ` : ''}${example.detail}${count > 1 && attempts.length === 0 ? ` (${count} times)` : suffix}`);
      }

      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push('This report was made by `site-audit`: accessibility (axe-core, pa11y),');
  lines.push('speed and scores (Lighthouse), visual difference (pixelmatch), careless and malicious');
  lines.push('input, random clicking (gremlins.js), security (OWASP ZAP, Nuclei).');

  return lines.join('\n');
}

/** The same finding across the whole site, counted once per rule. */
function byRule(list, settings) {
  const collected = new Map();

  for (const finding of list) {
    const key = finding.rule || finding.field || finding.detail;

    if (!collected.has(key)) {
      collected.set(key, { count: 0, screens: new Set(), example: finding });
    }

    const bucket = collected.get(key);

    bucket.count += 1;
    bucket.screens.add(shortScreen(finding.screen, settings.address));
  }

  const sorted = [...collected.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 15);
  const lines = ['| What | On how many screens | How many times |', '|---|---|---|'];

  for (const [key, { count, screens, example }] of sorted) {
    const description = example.rule ? `${key}: ${example.detail.replace(/\s*\(\d+ places\)/, '')}` : key;

    lines.push(`| ${description.slice(0, 90)} | ${screens.size} | ${count} |`);
  }

  if (collected.size > 15) {
    lines.push(`| ...and ${collected.size - 15} more kinds | | |`);
  }

  lines.push('');
  lines.push('The breakdown by screen is below.');
  lines.push('');

  return lines;
}

/** The time here, to the second, because two runs share a minute. */
function timestamp() {
  const now = new Date();
  const twoDigits = (number) => String(number).padStart(2, '0');

  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())} `
    + `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}:${twoDigits(now.getSeconds())}`;
}

function rank(type) {
  return (SEVERITY[type] || [9])[0];
}

function shortScreen(address, root) {
  try {
    return address.replace(new URL(root).origin, '') || '/';
  } catch {
    return address;
  }
}

module.exports = { writeReport, previousReport, compareRuns, separateAccepted, KEYS, INFORMATIONAL };
