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
const AGIRLIK = {
  'kotu-agir': [1, 'Güvenlik: ağır'],
  'maymun-betik': [2, 'Rastgele tıklamada betik hatası'],
  'maymun-istek': [2, 'Rastgele tıklamada sunucu hatası'],
  betik: [2, 'Ekranda betik hatası'],
  istek: [2, 'Sunucu hatası'],
  konsol: [3, 'Tarayıcı konsolunda hata'],
  'kotu-hafif': [3, 'Güvenlik: hafif'],
  'erisim-critical': [3, 'Erişim: ağır'],
  'erisim-serious': [4, 'Erişim: ciddi'],
  'adsiz-kutu': [4, 'Adı olmayan kutu'],
  'uyari-yok': [5, 'Kötü değere uyarı yok'],
  'erisim-moderate': [6, 'Erişim: orta'],
  'erisim-minor': [7, 'Erişim: küçük'],
  kutu: [7, 'Tarayıcı kutusu'],
  acilmadi: [2, 'Ekran açılmadı'],
  eksik: [8, 'Çalıştırılamayan bölüm'],
  not: [9, 'Not'],
};

/** Writes the report next to the project and says where it went. */
function raporYaz(bulgular, ayarlar, gecenSaniye) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.rapor);

  fs.mkdirSync(klasor, { recursive: true });

  const damga = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const mdYol = path.join(klasor, `denetim-${damga}.md`);
  const jsonYol = path.join(klasor, `denetim-${damga}.json`);

  fs.writeFileSync(jsonYol, JSON.stringify({ adres: ayarlar.adres, bulgular }, null, 1));
  fs.writeFileSync(mdYol, metin(bulgular, ayarlar, gecenSaniye));

  return { mdYol, jsonYol };
}

function metin(bulgular, ayarlar, gecenSaniye) {
  const satirlar = [];

  satirlar.push(`# Denetim raporu`);
  satirlar.push('');
  satirlar.push(`Adres: ${ayarlar.adres}`);
  satirlar.push(`Tarih: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  satirlar.push(`Süre: ${Math.round(gecenSaniye)} saniye`);
  satirlar.push(`Bulgu: ${bulgular.length}`);
  satirlar.push('');

  const gruplar = new Map();

  for (const bulgu of bulgular) {
    const [, ad] = AGIRLIK[bulgu.tur] || [9, bulgu.tur];

    if (!gruplar.has(ad)) gruplar.set(ad, []);

    gruplar.get(ad).push(bulgu);
  }

  const sirali = [...gruplar.entries()].sort((a, b) => sira(a[1][0].tur) - sira(b[1][0].tur));

  satirlar.push('## Özet');
  satirlar.push('');
  satirlar.push('| Ne | Kaç tane |');
  satirlar.push('|---|---|');

  for (const [ad, liste] of sirali) {
    satirlar.push(`| ${ad} | ${liste.length} |`);
  }

  satirlar.push('');

  for (const [ad, liste] of sirali) {
    satirlar.push(`## ${ad} (${liste.length})`);
    satirlar.push('');

    const ekranlar = new Map();

    for (const bulgu of liste) {
      const yol = kisaEkran(bulgu.ekran, ayarlar.adres);

      if (!ekranlar.has(yol)) ekranlar.set(yol, []);

      ekranlar.get(yol).push(bulgu);
    }

    for (const [ekran, bulgular2] of ekranlar) {
      satirlar.push(`### ${ekran}`);
      satirlar.push('');

      // The same complaint about twelve values on one box is one line, not
      // twelve: a report nobody finishes reading is a report nobody acts on.
      const toplanan = new Map();

      for (const bulgu of bulgular2) {
        const anahtar = bulgu.alan ? `${bulgu.alan}|${bulgu.ne.replace(/".*?"/, '"..."')}` : bulgu.ne;

        if (!toplanan.has(anahtar)) toplanan.set(anahtar, { ornek: bulgu, kac: 0, denemeler: [] });

        const girdi = toplanan.get(anahtar);

        girdi.kac += 1;

        if (bulgu.deneme) girdi.denemeler.push(bulgu.deneme);
      }

      for (const { ornek, kac, denemeler } of toplanan.values()) {
        const kuyruk = denemeler.length > 0 ? ` (${denemeler.slice(0, 6).join(', ')}${denemeler.length > 6 ? '...' : ''})` : '';

        satirlar.push(`- ${ornek.alan ? `**${ornek.alan}**: ` : ''}${ornek.ne}${kac > 1 && denemeler.length === 0 ? ` (${kac} kez)` : kuyruk}`);
      }

      satirlar.push('');
    }
  }

  satirlar.push('---');
  satirlar.push('');
  satirlar.push('Bu rapor `denetim` aracıyla üretildi: rastgele tıklama (gremlins.js),');
  satirlar.push('kötü ve aptal girdi, erişilebilirlik (axe-core) ve güvenlik taraması (OWASP ZAP).');

  return satirlar.join('\n');
}

function sira(tur) {
  return (AGIRLIK[tur] || [9])[0];
}

function kisaEkran(adres, kok) {
  try {
    return adres.replace(new URL(kok).origin, '') || '/';
  } catch {
    return adres;
  }
}

module.exports = { raporYaz };
