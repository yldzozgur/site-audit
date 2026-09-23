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

const GORUNTU = 'ghcr.io/zaproxy/zaproxy:stable';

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
function disaridanAdres(ayarlar) {
  if (ayarlar.disAdres) {
    return ayarlar.disAdres;
  }

  // Only the host name is swapped, and only when it is this machine. A blind
  // text replacement also changes a path that happens to say localhost, turns
  // 127.0.0.11 into something that is not an address at all, and misses
  // LOCALHOST written in capitals.
  try {
    const okunan = new URL(ayarlar.adres);

    if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(okunan.hostname.toLowerCase())) {
      okunan.hostname = 'host.docker.internal';
    }

    return okunan.toString();
  } catch {
    return ayarlar.adres;
  }
}

/** Whether Docker is here and willing. */
function dockerVarMi() {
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
function kotuDenemesi(ayarlar) {
  if (!dockerVarMi()) {
    return [{ ekran: ayarlar.adres, tur: 'eksik', ne: 'Docker çalışmıyor, kötü niyet taraması atlandı.' }];
  }

  const adres = disaridanAdres(ayarlar);

  const calisan = spawnSync('docker', [
    'run', '--rm',
    '--add-host', 'host.docker.internal:host-gateway',
    GORUNTU,
    'zap-baseline.py', '-t', adres, '-I', '-m', '2', '-T', String(ayarlar.kotuSuresi || 5),
  ], { encoding: 'utf8', timeout: (ayarlar.kotuSuresi || 5) * 60000 + 120000 });

  const yazi = `${calisan.stdout || ''}${calisan.stderr || ''}`;

  if (!yazi.trim()) {
    return [{ ekran: ayarlar.adres, tur: 'eksik', ne: 'ZAP hiçbir şey söylemedi; Docker görüntüsü indirilemedi olabilir.' }];
  }

  const bulgular = [];

  for (const satir of yazi.split('\n')) {
    // ZAP prints one line per finding: WARN-NEW, FAIL-NEW and so on.
    const bulunan = /^(FAIL|WARN)-NEW:\s*(.+?)\s*\[(\d+)\]/.exec(satir.trim());

    if (!bulunan) {
      continue;
    }

    bulgular.push({
      ekran: ayarlar.adres,
      tur: bulunan[1] === 'FAIL' ? 'kotu-agir' : 'kotu-hafif',
      ne: bulunan[2],
      kural: bulunan[3],
    });
  }

  if (bulgular.length === 0 && !/PASS:/.test(yazi)) {
    bulgular.push({
      ekran: ayarlar.adres,
      tur: 'eksik',
      ne: `ZAP okunamayan bir cevap verdi: ${yazi.trim().split('\n').slice(-2).join(' ').slice(0, 140)}`,
    });
  }

  return bulgular;
}

module.exports = { kotuDenemesi, dockerVarMi, disaridanAdres };
