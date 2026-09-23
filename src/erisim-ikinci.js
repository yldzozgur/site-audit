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
const puppeteer = require('puppeteer');
const { chromium } = require('playwright');

let tarayici = null;

/** Runs pa11y over one screen with the session the run already has. */
async function ikinciGorus(page, adres, ayarlar) {
  let sonuc = null;
  let sayfa = null;

  try {
    // pa11y is given a page of our own rather than told to open its own. A
    // cookie put in a header reaches the first request and nothing after it,
    // so the stylesheets of a site that guards them come back refused and the
    // screen is read without its own colours and layout: findings about
    // contrast and structure that describe a page nobody will ever see.
    if (!tarayici) {
      tarayici = await puppeteer.launch({
        executablePath: chromium.executablePath(),
        args: ['--no-sandbox'],
      });
    }

    sayfa = await tarayici.newPage();

    const cerezler = await page.context().cookies(adres).catch(() => []);

    if (cerezler.length > 0) {
      await sayfa.setCookie(...cerezler.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
        secure: c.secure,
        httpOnly: c.httpOnly,
      })));
    }

    sonuc = await pa11y(adres, {
      standard: 'WCAG2AA',
      timeout: 45000,
      browser: tarayici,
      page: sayfa,
      log: { debug() {}, error() {}, info() {} },
    });
  } catch (hata) {
    return [{ ekran: adres, tur: 'eksik', ne: `pa11y çalışmadı: ${String(hata.message).slice(0, 110)}` }];
  } finally {
    if (sayfa) {
      await sayfa.close().catch(() => {});
    }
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

  return bulgular;
}

/** Closes the second browser once the run has no more screens for it. */
async function ikinciKapat() {
  if (tarayici) {
    await tarayici.close().catch(() => {});
    tarayici = null;
  }
}

module.exports = { ikinciGorus, ikinciKapat };
