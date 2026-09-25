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

/**
 * Findings whose words carry a measurement rather than a fact.
 *
 * A score of 63 is 64 the next time, a screen 2.3 per cent different is 2.4,
 * and neither is a different finding. For these the words are left out of what
 * makes a finding itself; what it is about is in the type, the screen and the
 * field.
 */
const OLCUM = new Set(['puan', 'puan-dusuk', 'goruntu-degisti']);

/** Findings that say something happened rather than that something is wrong. */
const SOYLEM = new Set(['not']);

/** What a finding is, for the purpose of saying it is the same one as last time. */
function kimlik(bulgu) {
  // A score drifts by a point between two runs of the same unchanged screen.
  // Counting that as one finding closed and one opened would make the
  // comparison useless, so a score is known by what it measures, not its value.
  // A score drifts by a point, and a rule broken "in 9 places" becomes 10 when
  // a row is added to a table. Those two numbers are dropped, and no others:
  // blanking every digit would make three bad values typed into one box read
  // as one finding, and two of the three would disappear from both runs.
  const yazi = OLCUM.has(bulgu.tur) ? '' : String(bulgu.ne)
    .replace(/\(\d+ yerde\)/, '(N yerde)')
    .replace(/\(\d+ kez\)/, '(N kez)');

  return [bulgu.tur, bulgu.ekran, bulgu.alan || '', bulgu.kural || '', bulgu.deneme || '', yazi].join('|');
}

/** The findings of the newest report already in the folder, or nothing. */
function oncekiRapor(ayarlar) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.rapor);

  if (!fs.existsSync(klasor)) {
    return null;
  }

  // By when the file was written rather than by its name. The name is a time
  // too, but the clock it was written by has changed once already, and a name
  // from the old one sorts after a newer one, which silently compared a run
  // against something older than the one before it.
  const dosyalar = fs.readdirSync(klasor)
    .filter((d) => d.endsWith('.json'))
    .map((d) => ({ ad: d, ne_zaman: fs.statSync(path.join(klasor, d)).mtimeMs }))
    .sort((a, b) => a.ne_zaman - b.ne_zaman)
    .map((d) => d.ad);

  if (dosyalar.length === 0) {
    return null;
  }

  try {
    const okunan = JSON.parse(fs.readFileSync(path.join(klasor, dosyalar[dosyalar.length - 1]), 'utf8'));

    return {
      dosya: dosyalar[dosyalar.length - 1],
      bulgular: okunan.bulgular || [],
      bakildi: okunan.bakildi || null,
    };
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
function farkiSoyle(onceki, simdiki, bakildi) {
  // Comparing a run of two parts with a run of eight would report the six that
  // did not run as fixed, and so would a part that fell over, or a screen that
  // did not open today. What is compared is exactly what both runs looked at:
  // this part, on this screen, finishing both times.
  if (!onceki.bakildi) {
    return null;
  }

  const ortak = new Set(onceki.bakildi.filter((yer) => bakildi.includes(yer)));
  const bakilir = (bulgu) => {
    // A note is the run telling you what it did, not the site telling you
    // something is wrong. "The first picture was taken" is not a finding that
    // can close, and counting it as one puts a number on the line that says
    // what was fixed.
    if (SOYLEM.has(bulgu.tur)) {
      return false;
    }

    const bolum = nereden(bulgu);
    const nerede = ['kotu', 'bilinen'].includes(bolum) ? 'site' : bulgu.ekran;

    return ortak.has(`${bolum}|${nerede}`);
  };

  const eski = new Map(onceki.bulgular.filter(bakilir).map((b) => [kimlik(b), b]));
  const yeniler = new Map(simdiki.filter(bakilir).map((b) => [kimlik(b), b]));

  const kacar = new Map();

  for (const yer of [...new Set([...onceki.bakildi, ...bakildi])]) {
    if (ortak.has(yer)) {
      continue;
    }

    const ad = yer.split('|')[0];

    kacar.set(ad, (kacar.get(ad) || 0) + 1);
  }

  const bakilmayan = [...kacar.entries()].map(([ad, kac]) => (kac > 1 ? `${ad} (${kac} ekran)` : ad));

  return {
    dosya: onceki.dosya,
    bakilmayan,
    kapanan: [...eski.entries()].filter(([k]) => !yeniler.has(k)).map(([, b]) => b),
    yeni: [...yeniler.entries()].filter(([k]) => !eski.has(k)).map(([, b]) => b),
  };
}

/** Which part of the run a finding came from. */
function nereden(bulgu) {
  if (bulgu.bolum) {
    return bulgu.bolum;
  }

  const tur = bulgu.tur || '';

  if (tur === 'erisim-ikinci') return 'erisim2';
  if (tur.startsWith('erisim')) return 'erisim';
  if (tur.startsWith('puan')) return 'hiz';
  if (tur.startsWith('goruntu')) return 'goruntu';
  if (tur === 'uyari-yok') return 'aptal';
  if (tur.startsWith('maymun')) return 'maymun';
  if (tur.startsWith('kotu')) return 'kotu';
  if (tur.startsWith('bilinen')) return 'bilinen';

  // A screen that would not open, a part that could not run, a note: these
  // belong to whichever part met them, so they are never called closed.
  return '';
}

/** What a line in the accepted list may be about. */
const ANAHTARLAR = ['tur', 'ekran', 'alan', 'deneme', 'kural'];

/**
 * Whether the project has already looked at this one and said why it is right.
 *
 * Every part given has to match. A line with only a value named covers that
 * value everywhere; one that also names a box covers it in that box alone.
 */
function kabulEdildi(bulgu, kabul) {
  return (kabul || []).find((madde) => ANAHTARLAR.every(
    (alan) => madde[alan] === undefined || madde[alan] === bulgu[alan],
  )) || null;
}

/** Splits what was found from what the project has already answered for. */
function ayikla(bulgular, kabul) {
  const kalan = [];
  const kabuller = new Map();

  for (const bulgu of bulgular) {
    const madde = kabulEdildi(bulgu, kabul);

    if (!madde) {
      kalan.push(bulgu);

      continue;
    }

    if (!kabuller.has(madde.sebep)) {
      kabuller.set(madde.sebep, 0);
    }

    kabuller.set(madde.sebep, kabuller.get(madde.sebep) + 1);
  }

  return { kalan, kabuller };
}

/** Writes the report next to the project and says where it went. */
function raporYaz(bulgular, ayarlar, gecenSaniye, fark = null, kabuller = null) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.rapor);

  fs.mkdirSync(klasor, { recursive: true });

  // The report names screens and quotes what is on them, so it stays out of
  // the project's history the same way the pictures do.
  if (!fs.existsSync(path.join(klasor, '.gitignore'))) {
    fs.writeFileSync(path.join(klasor, '.gitignore'), '*\n');
  }

  const damga = saatDamgasi().replace(/[: ]/g, '-');
  const mdYol = path.join(klasor, `denetim-${damga}.md`);
  const jsonYol = path.join(klasor, `denetim-${damga}.json`);

  fs.writeFileSync(jsonYol, JSON.stringify({
    adres: ayarlar.adres,
    bolumler: ayarlar.bolumler,
    bakildi: ayarlar.bakildi || [],
    bakilmadi: ayarlar.bakilmadi || [],
    bulgular,
  }, null, 1));
  fs.writeFileSync(mdYol, metin(bulgular, ayarlar, gecenSaniye, fark, kabuller));

  return { mdYol, jsonYol };
}

function metin(bulgular, ayarlar, gecenSaniye, fark, kabuller) {
  const satirlar = [];

  satirlar.push(`# Denetim raporu`);
  satirlar.push('');
  satirlar.push(`Adres: ${ayarlar.adres}`);
  satirlar.push(`Tarih: ${saatDamgasi()}`);
  satirlar.push(`Süre: ${Math.round(gecenSaniye)} saniye`);
  // A note is the run saying what it did, not the site saying what is wrong.
  // Counted together they make a clean report look like a long list of faults.
  const notlar = bulgular.filter((b) => SOYLEM.has(b.tur)).length;

  satirlar.push(`Bulgu: ${bulgular.length - notlar}${notlar > 0 ? `, not: ${notlar}` : ''}`);
  satirlar.push(`Bölüm: ${(ayarlar.bolumler || []).join(', ')}`);
  satirlar.push('');

  if (kabuller && kabuller.size > 0) {
    const toplam = [...kabuller.values()].reduce((a, b) => a + b, 0);

    satirlar.push(`## Bakıldı ve doğru bulundu (${toplam})`);
    satirlar.push('');
    satirlar.push('Bunlar denetim.json içinde sebebiyle kabul edilmiş. Sebebe katılmıyorsan');
    satirlar.push('o satırı sil, bulgu geri gelir.');
    satirlar.push('');
    satirlar.push('| Sebep | Kaç tane |');
    satirlar.push('|---|---|');

    for (const [sebep, kac] of [...kabuller.entries()].sort((a, b) => b[1] - a[1])) {
      satirlar.push(`| ${sebep} | ${kac} |`);
    }

    satirlar.push('');
  }

  if (fark) {
    satirlar.push(`## Geçen koşuya göre (${fark.dosya})`);
    satirlar.push('');
    satirlar.push(`Kapanan: ${fark.kapanan.length}, yeni: ${fark.yeni.length}.`);

    if (fark.bakilmayan.length > 0) {
      satirlar.push('');
      satirlar.push(`İki koşudan birinde bakılmadığı için karşılaştırmaya girmeyen bölümler: ${fark.bakilmayan.join(', ')}.`);
    }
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

    // A long section read screen by screen is unreadable: the same broken rule
    // appears under twenty headings and nobody counts. What a person wants
    // first is which rule, and how much of the site it is on.
    if (liste.length > 15) {
      satirlar.push(...neyinKurali(liste, ayarlar));
    }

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
  satirlar.push('Bu rapor `denetim` aracıyla üretildi: erişilebilirlik (axe-core, pa11y),');
  satirlar.push('hız ve puanlar (Lighthouse), görüntü farkı (pixelmatch), aptal ve kötü niyetli');
  satirlar.push('girdi, rastgele tıklama (gremlins.js), güvenlik (OWASP ZAP, Nuclei).');

  return satirlar.join('\n');
}

/** The same finding across the whole site, counted once per rule. */
function neyinKurali(liste, ayarlar) {
  const toplanan = new Map();

  for (const bulgu of liste) {
    const anahtar = bulgu.kural || bulgu.alan || bulgu.ne;

    if (!toplanan.has(anahtar)) {
      toplanan.set(anahtar, { kac: 0, ekranlar: new Set(), ornek: bulgu });
    }

    const girdi = toplanan.get(anahtar);

    girdi.kac += 1;
    girdi.ekranlar.add(kisaEkran(bulgu.ekran, ayarlar.adres));
  }

  const sirali = [...toplanan.entries()].sort((a, b) => b[1].kac - a[1].kac).slice(0, 15);
  const satirlar = ['| Ne | Kaç ekranda | Kaç kez |', '|---|---|---|'];

  for (const [anahtar, { kac, ekranlar, ornek }] of sirali) {
    const anlat = ornek.kural ? `${anahtar}: ${ornek.ne.replace(/\s*\(\d+ yerde\)/, '')}` : anahtar;

    satirlar.push(`| ${anlat.slice(0, 90)} | ${ekranlar.size} | ${kac} |`);
  }

  if (toplanan.size > 15) {
    satirlar.push(`| ...ve ${toplanan.size - 15} çeşit daha | | |`);
  }

  satirlar.push('');
  satirlar.push('Ekran ekran dökümü aşağıda.');
  satirlar.push('');

  return satirlar;
}

/** The time here, to the second, because two runs share a minute. */
function saatDamgasi() {
  const simdi = new Date();
  const iki = (sayi) => String(sayi).padStart(2, '0');

  return `${simdi.getFullYear()}-${iki(simdi.getMonth() + 1)}-${iki(simdi.getDate())} `
    + `${iki(simdi.getHours())}:${iki(simdi.getMinutes())}:${iki(simdi.getSeconds())}`;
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

module.exports = { raporYaz, oncekiRapor, farkiSoyle, ayikla, ANAHTARLAR, SOYLEM };
