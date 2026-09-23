/**
 * The second opinion on the same screen.
 *
 * axe-core and HTML CodeSniffer, which is what pa11y runs, disagree often
 * enough to be worth both. One reads the page as a tree of roles, the other
 * reads it against the letter of the guideline, and each finds things the
 * other calls fine. Running only one of them is choosing which half to miss.
 *
 * pa11y brings its own browser, so the signed in session does not come with
 * it. The cookies of the run are handed over instead, otherwise every screen
 * behind the login would be scanned as the login page.
 */

'use strict';

const pa11y = require('pa11y');
const { chromium } = require('playwright');

/** Runs pa11y over one screen with the session the run already has. */
async function ikinciGorus(page, adres, ayarlar) {
  let sonuc = null;

  try {
    sonuc = await pa11y(adres, {
      standard: 'WCAG2AA',
      timeout: 45000,
      headers: { Cookie: await cerezYazisi(page, adres) },
      chromeLaunchConfig: {
        executablePath: chromium.executablePath(),
        args: ['--no-sandbox'],
      },
      log: { debug() {}, error() {}, info() {} },
    });
  } catch (hata) {
    return [{ ekran: adres, tur: 'eksik', ne: `pa11y çalışmadı: ${String(hata.message).slice(0, 110)}` }];
  }

  const bulgular = [];
  const toplanan = new Map();

  for (const konu of sonuc.issues) {
    if (konu.type !== 'error') {
      continue;
    }

    // The same rule broken on nine boxes is one line about the screen, not
    // nine lines about nodes nobody will look up.
    const anahtar = konu.code;

    if (!toplanan.has(anahtar)) {
      toplanan.set(anahtar, { mesaj: konu.message, kac: 0 });
    }

    toplanan.get(anahtar).kac += 1;
  }

  for (const [kod, { mesaj, kac }] of toplanan) {
    bulgular.push({
      ekran: adres,
      tur: 'erisim-ikinci',
      ne: `${mesaj} (${kac} yerde)`,
      kural: kod,
    });
  }

  if (ayarlar.olaylar) {
    ayarlar.olaylar.length = 0;
  }

  return bulgular;
}

/** The run's cookies, written the way a request header wants them. */
async function cerezYazisi(page, adres) {
  const cerezler = await page.context().cookies(adres).catch(() => []);

  return cerezler.map((c) => `${c.name}=${c.value}`).join('; ');
}

module.exports = { ikinciGorus };
