/**
 * The one that goes looking for holes: OWASP ZAP, in Docker, over the site.
 *
 * ZAP's baseline run crawls the address it is given and reports what it finds
 * without attacking anything: missing headers, a cookie left open, a form that
 * answers to somebody else's page. It is the same scan people put in front of
 * a release, and it needs nothing installed but Docker.
 *
 * Nothing here runs an active scan. An active scan writes to the site, and a
 * tool that can write to a site the office is using is a tool that will one
 * day empty it.
 */

'use strict';

const { execFileSync, spawnSync } = require('child_process');

const IMAGE = 'ghcr.io/zaproxy/zaproxy:stable';

/**
 * The address to hand a scanner running in a container.
 *
 * A project that says how it is reached from outside is taken at its word. One
 * that does not is assumed to be on this machine, and the container is given
 * the host's own name, which is not the same as localhost once you are inside
 * a container. That second case only half works: the pages of a site served on
 * localhost carry localhost in their own links, and the scanner following them
 * ends up knocking on its own door. Projects behind a tunnel should say so.
 */
function outsideAddress(settings) {
  if (settings.publicAddress) {
    return settings.publicAddress;
  }

  // Only the host name is swapped, and only when it is this machine. A blind
  // text replacement also changes a path that happens to say localhost, turns
  // 127.0.0.11 into something that is not an address at all, and misses
  // LOCALHOST written in capitals.
  try {
    const parsed = new URL(settings.address);

    if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(parsed.hostname.toLowerCase())) {
      parsed.hostname = 'host.docker.internal';
    }

    return parsed.toString();
  } catch {
    return settings.address;
  }
}

/** Whether Docker is here and willing. */
function hasDocker() {
  try {
    execFileSync('docker', ['info'], { stdio: 'pipe', timeout: 20000 });

    return true;
  } catch {
    return false;
  }
}

/**
 * Runs the baseline scan and turns its report into findings.
 *
 * The site under test is usually on this machine, so the container is given
 * the host's own network name rather than localhost, which inside a container
 * means the container.
 */
function securityCheck(settings) {
  if (!hasDocker()) {
    return [{ screen: settings.address, type: 'unavailable', detail: 'Docker is not running, the security scan was skipped.' }];
  }

  const address = outsideAddress(settings);

  const child = spawnSync('docker', [
    'run', '--rm',
    '--add-host', 'host.docker.internal:host-gateway',
    IMAGE,
    'zap-baseline.py', '-t', address, '-I', '-m', '2', '-T', String(settings.securityMinutes || 5),
  ], { encoding: 'utf8', timeout: (settings.securityMinutes || 5) * 60000 + 120000 });

  const text = `${child.stdout || ''}${child.stderr || ''}`;

  if (!text.trim()) {
    return [{ screen: settings.address, type: 'unavailable', detail: 'ZAP said nothing; the Docker image may not have downloaded.' }];
  }

  const findings = [];

  for (const line of text.split('\n')) {
    // ZAP prints one line per finding: WARN-NEW, FAIL-NEW and so on.
    const found = /^(FAIL|WARN)-NEW:\s*(.+?)\s*\[(\d+)\]/.exec(line.trim());

    if (!found) {
      continue;
    }

    findings.push({
      screen: settings.address,
      type: found[1] === 'FAIL' ? 'security-high' : 'security-low',
      detail: found[2],
      rule: found[3],
    });
  }

  if (findings.length === 0 && !/PASS:/.test(text)) {
    findings.push({
      screen: settings.address,
      type: 'unavailable',
      detail: `ZAP gave an answer that could not be read: ${text.trim().split('\n').slice(-2).join(' ').slice(0, 140)}`,
    });
  }

  return findings;
}

module.exports = { securityCheck, hasDocker, outsideAddress };
