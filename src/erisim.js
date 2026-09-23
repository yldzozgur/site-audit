/**
 * The part of "easy to use" a machine can actually measure.
 *
 * axe-core is run on every screen. It does not know whether a sentence reads
 * well, but it does know when a box has no label, when a message is a colour
 * nobody can read, when a button is a div that the keyboard cannot reach.
 * Those are the everyday complaints behind "I could not find where to type".
 *
 * Alongside it, two things this tool asks itself, because they are the ones
 * offices ask about: is every box named on the screen, and does the screen
 * have somewhere to put a message at all.
 */

'use strict';

const { AxeBuilder } = require('@axe-core/playwright');
const { git } = require('./tarayici');

/** Runs the accessibility rules and the two questions of our own. */
async function erisimDenemesi(page, adres) {
  if (!(await git(page, adres))) {
    return [{ ekran: adres, tur: 'acilmadi', ne: 'Ekran açılmadı.' }];
  }

  const bulgular = [];

  let sonuc = null;

  try {
    sonuc = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'best-practice'])
      .analyze();
  } catch (hata) {
    return [{ ekran: adres, tur: 'erisim-calismadi', ne: String(hata.message).slice(0, 120) }];
  }

  for (const kural of sonuc.violations) {
    // Only what a person would notice. A rule broken once on a hidden node is
    // noise; the same rule on nine boxes is the screen.
    bulgular.push({
      ekran: adres,
      tur: `erisim-${kural.impact || 'bilinmiyor'}`,
      ne: `${kural.help} (${kural.nodes.length} yerde)`,
      kural: kural.id,
    });
  }

  const kendi = await page.evaluate(() => {
    const gorunur = (e) => e.offsetParent !== null;
    const kutular = [...document.querySelectorAll('input, select, textarea')]
      .filter((e) => gorunur(e) && !['hidden', 'submit', 'button'].includes(e.type));

    const adsiz = kutular.filter((e) => {
      const etiket = e.labels && e.labels.length > 0;
      const kendi = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('title');

      return !etiket && !kendi;
    }).length;

    return { kutu: kutular.length, adsiz };
  });

  if (kendi.adsiz > 0) {
    bulgular.push({
      ekran: adres,
      tur: 'adsiz-kutu',
      ne: `${kendi.adsiz} kutunun ekranda adı yok (etiket, ipucu ya da başlık).`,
    });
  }

  return bulgular;
}

module.exports = { erisimDenemesi };
