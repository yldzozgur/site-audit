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
  'monkey-script': [2, 'Script error under random clicking'],
  'monkey-request': [2, 'Server error under random clicking'],
  script: [2, 'Script error on the screen'],
  request: [2, 'Server error'],
  console: [3, 'Error in the browser console'],
  'security-low': [3, 'Security: low'],
  'accessibility-critical': [3, 'Accessibility: critical'],
  'accessibility-serious': [4, 'Accessibility: serious'],
  'unnamed-box': [4, 'Box with no name'],
  'no-warning': [5, 'No warning about a bad value'],
  'accessibility-moderate': [6, 'Accessibility: moderate'],
  'accessibility-minor': [7, 'Accessibility: minor'],
  dialog: [7, 'Browser dialog'],
  unopened: [2, 'Screen did not open'],
  unavailable: [8, 'Section that could not run'],
  note: [9, 'Note'],
};

/** Writes the report next to the project and says where it went. */
function writeReport(findings, settings, elapsedSeconds) {
  const folder = path.resolve(settings.root, settings.report);

  fs.mkdirSync(folder, { recursive: true });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const mdPath = path.join(folder, `audit-${stamp}.md`);
  const jsonPath = path.join(folder, `audit-${stamp}.json`);

  fs.writeFileSync(jsonPath, JSON.stringify({ address: settings.address, findings }, null, 1));
  fs.writeFileSync(mdPath, render(findings, settings, elapsedSeconds));

  return { mdPath, jsonPath };
}

function render(findings, settings, elapsedSeconds) {
  const lines = [];

  lines.push(`# Audit report`);
  lines.push('');
  lines.push(`Address: ${settings.address}`);
  lines.push(`Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  lines.push(`Duration: ${Math.round(elapsedSeconds)} seconds`);
  lines.push(`Findings: ${findings.length}`);
  lines.push('');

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

module.exports = { writeReport };
