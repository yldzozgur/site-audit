/**
 * What the screen looked like last time, beside what it looks like now.
 *
 * Nothing here knows what a screen should look like. It knows what it looked
 * like on the run before, which is the question actually worth asking after a
 * change: did anything move that nobody meant to move. A stylesheet loaded in
 * the wrong order, a column that now wraps, a button pushed under the fold,
 * none of these fail a test and all of them reach the office as "it looks
 * broken".
 *
 * The first run has nothing to compare against, so it takes the reference and
 * says so. From the second run on, the difference is measured and written as a
 * picture with the changed pixels marked.
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const { git } = require('./tarayici');

/** Takes this run's picture of one screen and compares it with the last one. */
async function goruntuKarsilastir(page, adres, ayarlar) {
  const klasor = path.resolve(ayarlar.kok, ayarlar.goruntuKlasoru || 'denetim-goruntu');

  kendinaSakla(klasor);

  if (!(await git(page, adres))) {
    return [{ ekran: adres, tur: 'acilmadi', ne: 'Ekran açılmadı.' }];
  }

  const ad = adiniVer(adres, ayarlar.adres);
  const eskiYol = path.join(klasor, `${ad}.png`);
  const yeni = await page.screenshot({ fullPage: true });

  if (!fs.existsSync(eskiYol)) {
    fs.writeFileSync(eskiYol, yeni);

    return [{ ekran: adres, tur: 'not', ne: 'Karşılaştırma için ilk görüntü alındı, bu koşuda karşılaştırma yok.' }];
  }

  const { default: pixelmatch } = await import('pixelmatch');

  const eski = PNG.sync.read(fs.readFileSync(eskiYol));
  const simdi = PNG.sync.read(yeni);

  if (eski.width !== simdi.width || eski.height !== simdi.height) {
    fs.writeFileSync(eskiYol, yeni);

    return [{
      ekran: adres,
      tur: 'goruntu-degisti',
      kural: 'boyut',
      ne: `Ekranın boyu değişti: ${eski.width}x${eski.height} iken ${simdi.width}x${simdi.height} oldu.`,
    }];
  }

  const fark = new PNG({ width: eski.width, height: eski.height });
  const degisen = pixelmatch(eski.data, simdi.data, fark.data, eski.width, eski.height, { threshold: 0.12 });
  const oran = degisen / (eski.width * eski.height);

  // A cursor blinking and a clock ticking move pixels too. Below a thousandth
  // of the screen nobody would call it a change.
  if (oran < 0.001) {
    return [];
  }

  const farkYol = path.join(klasor, `${ad}-fark.png`);

  fs.writeFileSync(farkYol, PNG.sync.write(fark));
  fs.writeFileSync(eskiYol, yeni);

  return [{
    ekran: adres,
    tur: 'goruntu-degisti',
    kural: 'oran',
    ne: `Ekranın yüzde ${(oran * 100).toFixed(1)} kadarı geçen koşudan farklı. Fark resmi: ${path.basename(farkYol)}`,
  }];
}

/**
 * A folder the project will not accidentally publish.
 *
 * These are full page pictures of screens somebody had to sign in to see, so
 * they carry real names, real addresses, real records. A project where
 * somebody types `git add .` would commit them. The folder says on its own
 * that it stays out.
 */
function kendinaSakla(klasor) {
  fs.mkdirSync(klasor, { recursive: true });

  const yol = path.join(klasor, '.gitignore');

  if (!fs.existsSync(yol)) {
    fs.writeFileSync(yol, '*\n');
  }
}

/**
 * A file name a person can recognise, out of an address.
 *
 * Two addresses can wear down to the same readable name once the punctuation
 * is gone, and then one screen is compared against a picture of another. The
 * short mark of the whole address keeps them apart.
 */
function adiniVer(adres, kok) {
  let yazi = adres;

  try {
    yazi = adres.replace(new URL(kok).origin, '');
  } catch {
    yazi = adres;
  }

  const okunur = yazi.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'ana';
  const isaret = crypto.createHash('sha1').update(adres).digest('hex').slice(0, 8);

  return `${okunur}-${isaret}`;
}

module.exports = { goruntuKarsilastir };
