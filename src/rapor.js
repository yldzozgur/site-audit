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
  'bilinen-agir': [1, 'Bilinen açık: ağır'],
  'maymun-betik': [2, 'Rastgele tıklamada betik hatası'],
  'maymun-istek': [2, 'Rastgele tıklamada sunucu hatası'],
  betik: [2, 'Ekranda betik hatası'],
  istek: [2, 'Sunucu hatası'],
  konsol: [3, 'Tarayıcı konsolunda hata'],
  'kotu-hafif': [3, 'Güvenlik: hafif'],
  'bilinen-hafif': [3, 'Bilinen açık: hafif'],
  'erisim-critical': [3, 'Erişim: ağır'],
  'erisim-serious': [4, 'Erişim: ciddi'],
  'adsiz-kutu': [4, 'Adı olmayan kutu'],
  'goruntu-degisti': [4, 'Ekran geçen koşudan farklı'],
  'uyari-yok': [5, 'Kötü değere uyarı yok'],
  'puan-dusuk': [5, 'Puan beklenenin altında'],
  'erisim-ikinci': [6, 'Erişim: ikinci görüş (pa11y)'],
  'erisim-moderate': [6, 'Erişim: orta'],
  'erisim-minor': [7, 'Erişim: küçük'],
  kutu: [7, 'Tarayıcı kutusu'],
  puan: [8, 'Puanlar'],
  'erisim-calismadi': [8, 'Çalıştırılamayan bölüm'],
  acilmadi: [2, 'Ekran açılmadı'],
  eksik: [8, 'Çalıştırılamayan bölüm'],
  not: [9, 'Not'],
};

/** What a finding is, for the purpose of saying it is the same one as last time. */
function kimlik(bulgu) {
  // A score drifts by a point between two runs of the same unchanged screen.
  // Counting that as one finding closed and one opened would make the
  // comparison useless, so a score is known by what it measures, not its value.
  const yazi = bulgu.tur === 'puan' ? '' : bulgu.ne;

  return [bulgu.tur, bulgu.ekran, bulgu.alan || '', bulgu.kural || '', yazi].join('|');
}

/** The findings of the newest report already in the folder, or nothing. */
function oncekiRapor(ayarlar) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.rapor);

  if (!fs.existsSync(klasor)) {
    return null;
  }

  const dosyalar = fs.readdirSync(klasor).filter((d) => d.endsWith('.json')).sort();

  if (dosyalar.length === 0) {
    return null;
  }

  try {
    const okunan = JSON.parse(fs.readFileSync(path.join(klasor, dosyalar[dosyalar.length - 1]), 'utf8'));

    return { dosya: dosyalar[dosyalar.length - 1], bulgular: okunan.bulgular || [] };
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
function farkiSoyle(onceki, simdiki) {
  const eski = new Map(onceki.bulgular.map((b) => [kimlik(b), b]));
  const yeniler = new Map(simdiki.map((b) => [kimlik(b), b]));

  return {
    dosya: onceki.dosya,
    kapanan: [...eski.entries()].filter(([k]) => !yeniler.has(k)).map(([, b]) => b),
    yeni: [...yeniler.entries()].filter(([k]) => !eski.has(k)).map(([, b]) => b),
  };
}

/** Writes the report next to the project and says where it went. */
function raporYaz(bulgular, ayarlar, gecenSaniye, fark = null) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.rapor);

  fs.mkdirSync(klasor, { recursive: true });

  const damga = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const mdYol = path.join(klasor, `denetim-${damga}.md`);
  const jsonYol = path.join(klasor, `denetim-${damga}.json`);

  fs.writeFileSync(jsonYol, JSON.stringify({ adres: ayarlar.adres, bulgular }, null, 1));
  fs.writeFileSync(mdYol, metin(bulgular, ayarlar, gecenSaniye, fark));

  return { mdYol, jsonYol };
}

function metin(bulgular, ayarlar, gecenSaniye, fark) {
  const satirlar = [];

  satirlar.push(`# Denetim raporu`);
  satirlar.push('');
  satirlar.push(`Adres: ${ayarlar.adres}`);
  satirlar.push(`Tarih: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
  satirlar.push(`Süre: ${Math.round(gecenSaniye)} saniye`);
  satirlar.push(`Bulgu: ${bulgular.length}`);
  satirlar.push(`Bölüm: ${(ayarlar.bolumler || []).join(', ')}`);
  satirlar.push('');

  if (fark) {
    satirlar.push(`## Geçen koşuya göre (${fark.dosya})`);
    satirlar.push('');
    satirlar.push(`Kapanan: ${fark.kapanan.length}, yeni: ${fark.yeni.length}.`);
    satirlar.push('');

    if (fark.yeni.length > 0) {
      satirlar.push('Yeni olanlar:');

      for (const bulgu of fark.yeni.slice(0, 25)) {
        satirlar.push(`- ${kisaEkran(bulgu.ekran, ayarlar.adres)}: ${bulgu.ne}`);
      }

      if (fark.yeni.length > 25) {
        satirlar.push(`- ...ve ${fark.yeni.length - 25} tane daha.`);
      }

      satirlar.push('');
    }
  }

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

module.exports = { raporYaz, oncekiRapor, farkiSoyle };
