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

/** What a finding is, for the purpose of saying it is the same one as last time. */
function identity(finding) {
  // A score drifts by a point between two runs of the same unchanged screen.
  // Counting that as one finding closed and one opened would make the
  // comparison useless, so a score is known by what it measures, not its value.
  const text = finding.type === 'score' ? '' : finding.detail;

  return [finding.type, finding.screen, finding.field || '', finding.rule || '', text].join('|');
}

/** The findings of the newest report already in the folder, or nothing. */
function previousReport(settings) {
  const folder = path.resolve(settings.root, settings.report);

  if (!fs.existsSync(folder)) {
    return null;
  }

  const files = fs.readdirSync(folder).filter((d) => d.endsWith('.json')).sort();

  if (files.length === 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(folder, files[files.length - 1]), 'utf8'));

    return { file: files[files.length - 1], findings: parsed.findings || [] };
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
function compareRuns(previous, current) {
  const previousFindings = new Map(previous.findings.map((b) => [identity(b), b]));
  const currentFindings = new Map(current.map((b) => [identity(b), b]));

  return {
    file: previous.file,
    closed: [...previousFindings.entries()].filter(([k]) => !currentFindings.has(k)).map(([, b]) => b),
    opened: [...currentFindings.entries()].filter(([k]) => !previousFindings.has(k)).map(([, b]) => b),
  };
}

/** Writes the report next to the project and says where it went. */
function writeReport(findings, settings, elapsedSeconds, diff = null) {
  const folder = path.resolve(settings.root, settings.report);

  fs.mkdirSync(folder, { recursive: true });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const mdPath = path.join(folder, `audit-${stamp}.md`);
  const jsonPath = path.join(folder, `audit-${stamp}.json`);

  fs.writeFileSync(jsonPath, JSON.stringify({ address: settings.address, findings }, null, 1));
  fs.writeFileSync(mdPath, render(findings, settings, elapsedSeconds, diff));

  return { mdPath, jsonPath };
}

function render(findings, settings, elapsedSeconds, diff) {
  const lines = [];

  lines.push(`# Audit report`);
  lines.push('');
  lines.push(`Address: ${settings.address}`);
  lines.push(`Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  lines.push(`Duration: ${Math.round(elapsedSeconds)} seconds`);
  lines.push(`Findings: ${findings.length}`);
  lines.push(`Sections: ${(settings.sections || []).join(', ')}`);
  lines.push('');

  if (diff) {
    lines.push(`## Compared with the last run (${diff.file})`);
    lines.push('');
    lines.push(`Closed: ${diff.closed.length}, new: ${diff.opened.length}.`);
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
  lines.push('This report was made by `site-audit`: random clicking (gremlins.js),');
  lines.push('malicious and careless input, accessibility (axe-core) and a security scan (OWASP ZAP).');

  return lines.join('\n');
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

module.exports = { writeReport, previousReport, compareRuns };
