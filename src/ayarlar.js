/**
 * What the tool is pointed at, and what it is allowed to do there.
 *
 * Every project keeps its own denetim.json beside its code. Nothing is
 * guessed: a run against the wrong site, or one that presses Delete on real
 * records, costs more than the run is worth.
 */

'use strict';

const fs = require('fs');
const path = require('path');

/** What a project has to say, and what it may leave out. */
const VARSAYILAN = {
  // The address the walk starts at.
  adres: '',
  // How to sign in, if the screens need it.
  giris: null,
  // Screens to walk. Empty means: follow the links from the start address.
  ekranlar: [],
  // How far to follow links when the list above is empty.
  derinlik: 1,
  // Addresses never to open, as plain text fragments.
  dokunma: [],
  // Words on buttons this run must not press, whatever the screen calls them.
  basma: ['delete', 'remove', 'sil', 'kaldır', 'logout', 'log out', 'çıkış'],
  // Which parts to run.
  bolumler: ['aptal', 'maymun', 'erisim', 'kotu'],
  // How long a monkey run lasts on one screen, in milliseconds.
  maymunSuresi: 8000,
  // Where the report is written.
  rapor: 'denetim-raporu',
};

/**
 * Reads the file, fills in what it does not say, and refuses what cannot work.
 *
 * @param {string} nerede path of the config file, or a folder holding one
 */
function ayarlariOku(nerede) {
  const yol = fs.existsSync(nerede) && fs.statSync(nerede).isDirectory()
    ? path.join(nerede, 'denetim.json')
    : nerede;

  if (!fs.existsSync(yol)) {
    throw new Error(`Ayar dosyası yok: ${yol}. Örnek için: denetim ornek > denetim.json`);
  }

  let okunan;

  try {
    okunan = JSON.parse(fs.readFileSync(yol, 'utf8'));
  } catch (hata) {
    throw new Error(`${yol} okunamadı: ${hata.message}`);
  }

  const ayarlar = { ...VARSAYILAN, ...okunan };

  if (!ayarlar.adres || !/^https?:\/\//.test(ayarlar.adres)) {
    throw new Error('denetim.json içinde "adres" http ile başlayan bir adres olmalı.');
  }

  if (ayarlar.giris && (!ayarlar.giris.adres || !ayarlar.giris.kullanici)) {
    throw new Error('"giris" verilecekse en az "adres" ve "kullanici" alanları gerekir.');
  }

  ayarlar.kok = path.dirname(path.resolve(yol));

  // A password in a file is a password in a repository one day. Written as
  // ${NAME} it is read from the environment instead, and a missing one is
  // said plainly rather than tried as a literal.
  if (ayarlar.giris) {
    for (const alan of ['kullanici', 'sifre']) {
      const deger = ayarlar.giris[alan];
      const bulunan = typeof deger === 'string' ? /^\$\{([A-Z0-9_]+)\}$/.exec(deger) : null;

      if (!bulunan) {
        continue;
      }

      if (!process.env[bulunan[1]]) {
        throw new Error(`${bulunan[0]} isteniyor ama ortamda ${bulunan[1]} yok.`);
      }

      ayarlar.giris[alan] = process.env[bulunan[1]];
    }
  }

  return ayarlar;
}

module.exports = { ayarlariOku, VARSAYILAN };
