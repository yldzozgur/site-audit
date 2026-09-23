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

  const adres = ayarlar.adres.replace('localhost', 'host.docker.internal').replace('127.0.0.1', 'host.docker.internal');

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

module.exports = { kotuDenemesi, dockerVarMi };
