/**
 * Which screens the run is about.
 *
 * A project can name them, and most should: a named list is the same list
 * tomorrow, so two runs can be compared. When it names none, the links on the
 * first page are followed, once, which is enough to find the screens a menu
 * offers without wandering into the whole internet.
 */

'use strict';

const { git } = require('./tarayici');

/** The screens to walk, as full addresses. */
async function ekranlariBul(page, ayarlar) {
  if (ayarlar.ekranlar.length > 0) {
    return ayarlar.ekranlar
      .map((ekran) => (/^https?:\/\//.test(ekran) ? ekran : new URL(ekran, ayarlar.adres).toString()))
      .filter((ekran) => !atlanir(ekran, ayarlar));
  }

  const bulunan = new Set([ayarlar.adres]);
  let sira = [ayarlar.adres];

  for (let kat = 0; kat < Math.max(1, ayarlar.derinlik); kat += 1) {
    const sonraki = [];

    for (const adres of sira) {
      if (!(await git(page, adres))) {
        continue;
      }

      const baglantilar = await page.evaluate(() => [...document.querySelectorAll('a[href]')]
        .filter((a) => a.offsetParent !== null)
        .map((a) => a.href));

      for (const baglanti of baglantilar) {
        if (!ayniSite(baglanti, ayarlar.adres) || atlanir(baglanti, ayarlar)) {
          continue;
        }

        const temiz = baglanti.split('#')[0];

        if (!bulunan.has(temiz)) {
          bulunan.add(temiz);
          sonraki.push(temiz);
        }
      }
    }

    sira = sonraki;
  }

  return [...bulunan];
}

/** Whether an address belongs to the site under test. */
function ayniSite(adres, kok) {
  try {
    return new URL(adres).host === new URL(kok).host;
  } catch {
    return false;
  }
}

/** Whether the project asked for this address to be left alone. */
function atlanir(adres, ayarlar) {
  return ayarlar.dokunma.some((parca) => adres.includes(parca));
}

module.exports = { ekranlariBul, atlanir };
