/**
 * How the screen behaves on the day the office is in a hurry.
 *
 * Lighthouse opens the screen the way a browser does and measures what the
 * person waiting actually feels: when the first thing appears, when the page
 * stops moving under the cursor, how much of the wait is the site's own doing.
 * It scores four things, and a score is only useful as a number to beat next
 * month, so the score goes in the report whether it is good or bad.
 *
 * It runs in the browser this run already opened, through the debugging port,
 * so the screens behind the login are measured as the office sees them and not
 * as a login page.
 */

'use strict';

/**
 * Categories worth reporting, and the score below which somebody should look.
 *
 * Accessibility is not among them although Lighthouse offers it: two tools in
 * this run already read the screen for that, with more rules, and a report
 * that says 100 out of 100 beside nine failures of its own is a report nobody
 * trusts. Search engine score is asked for only when the screens are public,
 * because a panel behind a login is not meant to be found.
 */
const BOLUMLER = [
  ['performance', 'Hız', 0.7],
  ['best-practices', 'İyi alışkanlıklar', 0.9],
];

const HERKESE_ACIK = ['seo', 'Arama motoru', 0.8];

/** Measures one screen and says what came out. */
async function hizOlcumu(adres, ayarlar) {
  const bakilacak = ayarlar.giris ? BOLUMLER : [...BOLUMLER, HERKESE_ACIK];

  if (!ayarlar.cdpPort) {
    return [{ ekran: adres, tur: 'eksik', ne: 'Tarayıcı ölçüm portu açılmadı, hız bölümü atlandı.' }];
  }

  let sonuc = null;

  try {
    const { default: lighthouse } = await import('lighthouse');

    sonuc = await lighthouse(adres, {
      port: ayarlar.cdpPort,
      output: 'json',
      logLevel: 'silent',
      disableStorageReset: true,
      onlyCategories: bakilacak.map(([ad]) => ad),
    }, {
      extends: 'lighthouse:default',
      settings: {
        // A panel the office opens on a desk is not a phone on a bad signal,
        // and measuring it as one produces a number nobody can act on.
        formFactor: 'desktop',
        screenEmulation: { disabled: true },
        throttlingMethod: 'provided',
      },
    });
  } catch (hata) {
    return [{ ekran: adres, tur: 'eksik', ne: `Lighthouse çalışmadı: ${String(hata.message).slice(0, 110)}` }];
  }

  if (!sonuc || !sonuc.lhr || !sonuc.lhr.categories) {
    return [{ ekran: adres, tur: 'eksik', ne: 'Lighthouse okunabilir bir sonuç vermedi.' }];
  }

  const bulgular = [];

  for (const [ad, baslik, esik] of bakilacak) {
    const bolum = sonuc.lhr.categories[ad];

    if (!bolum || bolum.score === null) {
      continue;
    }

    const puan = Math.round(bolum.score * 100);

    if (bolum.score >= esik) {
      bulgular.push({ ekran: adres, tur: 'puan', ne: `${baslik}: ${puan}/100`, alan: ad });

      continue;
    }

    bulgular.push({
      ekran: adres,
      tur: 'puan-dusuk',
      ne: `${baslik} puanı ${puan}/100, beklenen en az ${Math.round(esik * 100)}.`,
      alan: ad,
    });
  }

  // One number the office understands: how long until the screen stops moving.
  // Lighthouse follows redirects without saying so. A screen that answers the
  // login page was not measured, and its score belongs to that page.
  const varilan = sonuc.lhr.finalDisplayedUrl || sonuc.lhr.finalUrl || '';

  if (varilan && !ayniEkran(adres, varilan)) {
    return [{
      ekran: adres,
      tur: 'eksik',
      ne: `Ölçüm bu ekranda yapılamadı, tarayıcı ${ayrilmis(varilan)} sayfasına gitti.`,
    }];
  }

  const bekleme = sonuc.lhr.audits && sonuc.lhr.audits.interactive;

  if (bekleme && typeof bekleme.numericValue === 'number' && bekleme.numericValue > 5000) {
    bulgular.push({
      ekran: adres,
      tur: 'puan-dusuk',
      ne: `Ekran kullanılabilir hale gelmesi ${(bekleme.numericValue / 1000).toFixed(1)} saniye sürüyor.`,
      alan: 'interactive',
    });
  }

  return bulgular;
}

/**
 * Whether the browser ended up on the screen it was sent to.
 *
 * Not the same address: a screen that saves something and comes back adds a
 * word of its own to the end, and that is the same screen. What matters is
 * that the path is the same and that nothing asked for was dropped or
 * changed on the way, which is what a redirect to a login page does.
 */
function ayniEkran(istenen, varilan) {
  try {
    const a = new URL(istenen);
    const b = new URL(varilan);

    if (`${a.origin}${a.pathname.replace(/\/+$/, '')}` !== `${b.origin}${b.pathname.replace(/\/+$/, '')}`) {
      return false;
    }

    for (const [ad, deger] of a.searchParams) {
      if (b.searchParams.get(ad) !== deger) {
        return false;
      }
    }

    return true;
  } catch {
    return ayrilmis(istenen) === ayrilmis(varilan);
  }
}

/**
 * An address as the comparison needs it, so a redirect is seen as one.
 *
 * The question this answers is whether the screen measured is the screen
 * asked for. On a panel where every screen is one file and a question mark,
 * dropping the question would make every screen look like every other, and a
 * measurement of the login page would pass as the page it was sent from.
 * A trailing slash is not a different screen, and nor is the order of the
 * things after the question mark.
 */
function ayrilmis(adres) {
  try {
    const okunan = new URL(adres);
    const yol = okunan.pathname.replace(/\/+$/, '');
    const sorular = [...okunan.searchParams.entries()].sort().map(([a, b]) => `${a}=${b}`).join('&');

    return `${okunan.origin}${yol}${sorular ? `?${sorular}` : ''}`;
  } catch {
    return adres;
  }
}

module.exports = { hizOlcumu };
