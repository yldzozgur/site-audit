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
const { ANAHTARLAR } = require('./rapor');

/** What a project has to say, and what it may leave out. */
const VARSAYILAN = {
  // The address the walk starts at.
  adres: '',
  // The address the site answers to from outside, for the two scanners that
  // look at it the way a stranger would. A site served on localhost writes
  // localhost into its own pages, and a scanner in a container following those
  // links reaches itself, so a project behind a tunnel gives that address here.
  disAdres: '',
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
  // Which parts to run. The order they are written here is not the order they
  // run in; that is fixed, in SIRA below.
  bolumler: ['erisim', 'erisim2', 'hiz', 'goruntu', 'aptal', 'kotu', 'bilinen'],
  // How long a monkey run lasts on one screen, in milliseconds.
  maymunSuresi: 8000,
  // Measuring speed costs about fifteen seconds a screen, so only the first
  // few are measured unless the project says otherwise.
  hizEnCok: 3,
  // How many minutes the security scans may take.
  kotuSuresi: 5,
  bilinenSuresi: 8,
  // Where last run's pictures are kept.
  goruntuKlasoru: 'denetim-goruntu',
  // Findings the project has looked at and decided are right, each with the
  // reason written down. They are not hidden: they are counted and their
  // reasons are printed, so the next person can disagree with them.
  kabul: [],
  // Where the report is written.
  rapor: 'denetim-raporu',
};

/**
 * The order the parts run in, and what each one is allowed to touch.
 *
 * It goes from the parts that only look, through the ones that type without
 * sending, to the one that presses things. The reason is not tidiness: the
 * monkey changes what the site holds, so everything that reads the site as the
 * office left it has to have finished before it starts. The two security scans
 * come last because they take minutes rather than seconds.
 */
const SIRA = [
  { ad: 'erisim', nasil: 'ekran', anlat: 'Erişilebilirlik (axe-core)' },
  { ad: 'erisim2', nasil: 'ekran', anlat: 'Erişilebilirlik, ikinci görüş (pa11y)' },
  { ad: 'hiz', nasil: 'ekran', anlat: 'Hız ve puanlar (Lighthouse)' },
  { ad: 'goruntu', nasil: 'ekran', anlat: 'Geçen koşuyla görüntü farkı' },
  { ad: 'aptal', nasil: 'ekran', anlat: 'Aptal ve kötü niyetli girdiler' },
  { ad: 'maymun', nasil: 'ekran', anlat: 'Rastgele tıklama (gremlins.js), VERİYE DOKUNUR' },
  { ad: 'kotu', nasil: 'site', anlat: 'Güvenlik taraması (OWASP ZAP)' },
  { ad: 'bilinen', nasil: 'site', anlat: 'Bilinen açıklar (Nuclei)' },
];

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

  // A part named in the file that nothing answers to used to be accepted in
  // silence, and the report then said it had run.
  const taninmayan = (ayarlar.bolumler || []).filter((b) => !SIRA.some((s) => s.ad === b));

  if (taninmayan.length > 0) {
    throw new Error(`denetim.json içinde bilinmeyen bölüm: ${taninmayan.join(', ')}. `
      + `Bölümler: ${SIRA.map((s) => s.ad).join(', ')}`);
  }

  if (ayarlar.kabul === null || ayarlar.kabul === undefined) {
    ayarlar.kabul = [];
  }

  if (!Array.isArray(ayarlar.kabul)) {
    throw new Error('"kabul" bir liste olmalı: [ { "alan": "...", "sebep": "..." } ]');
  }

  for (const [sira, madde] of ayarlar.kabul.entries()) {
    const nerede = `"kabul" listesinin ${sira + 1}. maddesi`;

    if (!madde || typeof madde !== 'object' || Array.isArray(madde)) {
      throw new Error(`${nerede} bir nesne olmalı: { "alan": "...", "sebep": "..." }`);
    }

    if (typeof madde.sebep !== 'string' || madde.sebep.trim() === '') {
      throw new Error(`${nerede} için "sebep" yazılmamış. `
        + 'Bir bulgu ancak sebebi yazıldığında kabul edilebilir.');
    }

    const yabanci = Object.keys(madde).filter((ad) => ad !== 'sebep' && !ANAHTARLAR.includes(ad));

    // A key nobody recognises is a typo, and a typo means the line matches on
    // nothing at all, which quietly accepts every finding there is.
    if (yabanci.length > 0) {
      throw new Error(`${nerede} içinde tanınmayan anahtar: ${yabanci.join(', ')}. `
        + `Kullanılabilecekler: ${ANAHTARLAR.join(', ')}, sebep`);
    }

    if (!ANAHTARLAR.some((ad) => madde[ad] !== undefined)) {
      throw new Error(`${nerede} neyi kabul ettiğini söylemiyor. `
        + `En az biri gerekli: ${ANAHTARLAR.join(', ')}`);
    }
  }

  ayarlar.kok = path.dirname(path.resolve(yol));

  // A password in a file is a password in a repository one day. Written as
  // ${NAME} it is read from the environment instead, and a missing one is
  // said plainly rather than tried as a literal.
  if (ayarlar.giris) {
    for (const alan of ['kullanici', 'sifre']) {
      const deger = ayarlar.giris[alan];

      if (typeof deger !== 'string') {
        continue;
      }

      const bulunan = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(deger);

      if (!bulunan) {
        // A password may hold a dollar and most do not mean anything by it.
        // What is refused is the shape somebody meant as a variable and got
        // slightly wrong, because sent as it stands it becomes a password in
        // the site's own record of who failed to sign in.
        if (/^\$[A-Za-z_][A-Za-z0-9_]*$/.test(deger) || /\$\{/.test(deger)) {
          throw new Error(`"${alan}" bir ortam değişkeni gibi yazılmış ama biçim yanlış. Doğrusu: ${'${ADI}'}`);
        }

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

module.exports = { ayarlariOku, VARSAYILAN, SIRA };
