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
const { dockerVarMi } = require('./kotu');

const GORUNTU = 'projectdiscovery/nuclei:latest';

/** Runs the template scan over the site and reads back what matched. */
function bilinenAciklar(ayarlar) {
  if (!dockerVarMi()) {
    return [{ ekran: ayarlar.adres, tur: 'eksik', ne: 'Docker çalışmıyor, bilinen açık taraması atlandı.' }];
  }

  const adres = ayarlar.adres
    .replace('localhost', 'host.docker.internal')
    .replace('127.0.0.1', 'host.docker.internal');

  const calisan = spawnSync('docker', [
    'run', '--rm',
    '--add-host', 'host.docker.internal:host-gateway',
    GORUNTU,
    '-target', adres,
    '-jsonl',
    '-severity', 'low,medium,high,critical',
    '-rate-limit', '20',
    '-timeout', '10',
    '-silent',
    '-disable-update-check',
  ], { encoding: 'utf8', timeout: (ayarlar.bilinenSuresi || 8) * 60000 });

  const yazi = `${calisan.stdout || ''}`;

  if (calisan.error) {
    return [{ ekran: ayarlar.adres, tur: 'eksik', ne: `Nuclei çalışmadı: ${String(calisan.error.message).slice(0, 110)}` }];
  }

  const bulgular = [];

  for (const satir of yazi.split('\n')) {
    if (!satir.trim().startsWith('{')) {
      continue;
    }

    let okunan = null;

    try {
      okunan = JSON.parse(satir);
    } catch {
      continue;
    }

    const bilgi = okunan.info || {};
    const agirlik = String(bilgi.severity || 'low').toLowerCase();

    bulgular.push({
      ekran: okunan['matched-at'] || ayarlar.adres,
      tur: ['high', 'critical'].includes(agirlik) ? 'bilinen-agir' : 'bilinen-hafif',
      ne: `${bilgi.name || okunan['template-id']} (${agirlik})`,
      kural: okunan['template-id'],
    });
  }

  if (bulgular.length === 0 && !yazi.trim()) {
    return [{ ekran: ayarlar.adres, tur: 'not', ne: 'Nuclei bilinen bir açık bulmadı.' }];
  }

  return bulgular;
}

module.exports = { bilinenAciklar };
