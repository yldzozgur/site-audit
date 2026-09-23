/**
 * The holes somebody already wrote down.
 *
 * Nuclei carries a few thousand templates of known problems: a version of a
 * plugin with a published hole, a settings file left readable, a panel sitting
 * at its default address. It is the opposite of thinking: it checks the list.
 *
 * That is exactly why it belongs here. Most sites are not broken into by a new
 * idea, they are broken into by an old one nobody got round to closing, and no
 * amount of careful reading of our own code finds a hole in somebody else's.
 */

'use strict';

const { spawnSync } = require('child_process');
const { hasDocker } = require('./security');

const IMAGE = 'projectdiscovery/nuclei:latest';

/** Runs the template scan over the site and reads back what matched. */
function knownHoles(settings) {
  if (!hasDocker()) {
    return [{ screen: settings.address, type: 'unavailable', detail: 'Docker is not running, the known holes scan was skipped.' }];
  }

  const address = settings.address
    .replace('localhost', 'host.docker.internal')
    .replace('127.0.0.1', 'host.docker.internal');

  const child = spawnSync('docker', [
    'run', '--rm',
    '--add-host', 'host.docker.internal:host-gateway',
    IMAGE,
    '-target', address,
    '-jsonl',
    '-severity', 'low,medium,high,critical',
    '-rate-limit', '20',
    '-timeout', '10',
    '-silent',
    '-disable-update-check',
  ], { encoding: 'utf8', timeout: (settings.knownMinutes || 8) * 60000 });

  const text = `${child.stdout || ''}`;

  if (child.error) {
    return [{ screen: settings.address, type: 'unavailable', detail: `Nuclei did not run: ${String(child.error.message).slice(0, 110)}` }];
  }

  const findings = [];

  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('{')) {
      continue;
    }

    let parsed = null;

    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }

    const info = parsed.info || {};
    const severity = String(info.severity || 'low').toLowerCase();

    findings.push({
      screen: parsed['matched-at'] || settings.address,
      type: ['high', 'critical'].includes(severity) ? 'known-high' : 'known-low',
      detail: `${info.name || parsed['template-id']} (${severity})`,
      rule: parsed['template-id'],
    });
  }

  if (findings.length === 0 && !text.trim()) {
    return [{ screen: settings.address, type: 'note', detail: 'Nuclei found no known hole.' }];
  }

  return findings;
}

module.exports = { knownHoles };
