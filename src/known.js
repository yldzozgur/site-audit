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
const { hasDocker, outsideAddress } = require('./security');

const IMAGE = 'projectdiscovery/nuclei:latest';
const TEMPLATE_VOLUME = 'audit-nuclei-templates';

/** Runs the template scan over the site and reads back what matched. */
function knownHoles(settings) {
  if (!hasDocker()) {
    return [{ screen: settings.address, type: 'unavailable', detail: 'Docker is not running, the known holes scan was skipped.' }];
  }

  const address = outsideAddress(settings);

  // The templates are the whole tool, and the image does not carry them. They
  // are downloaded into a volume that outlives the container, so the first run
  // pays for them and the rest do not.
  const child = spawnSync('docker', [
    'run', '--rm',
    '--add-host', 'host.docker.internal:host-gateway',
    '-v', `${TEMPLATE_VOLUME}:/root/nuclei-templates`,
    IMAGE,
    '-target', address,
    '-jsonl',
    '-severity', 'low,medium,high,critical',
    '-rate-limit', '20',
    '-timeout', '10',
    '-silent',
    // Some templates prove a hole by making the site call a server on the
    // internet. That server then knows the address of a panel nobody outside
    // was meant to know about, so it is turned off.
    '-no-interactsh',
  ], { encoding: 'utf8', timeout: (settings.knownMinutes || 8) * 60000 });

  const text = `${child.stdout || ''}`;
  const complaints = `${child.stderr || ''}`;

  if (child.error) {
    return [{ screen: settings.address, type: 'unavailable', detail: `Nuclei did not run: ${String(child.error.message).slice(0, 110)}` }];
  }

  // Nuclei says "no results found" whether it looked and found nothing or
  // never looked at all. A run that ended badly is not a clean site.
  if (child.status !== 0 || /\bFTL\b|no templates provided/.test(complaints)) {
    const reason = (complaints.match(/\[FTL\][^\n]*/) || [complaints.trim().split('\n').pop() || ''])[0];

    return [{ screen: settings.address, type: 'unavailable', detail: `The Nuclei scan did not finish: ${reason.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 140)}` }];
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
