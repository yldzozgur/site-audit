/**
 * The careless hand and the bad one, in every box on the screen.
 *
 * Each field gets the same list of values: the ones a tired person types by
 * mistake, and the ones somebody types on purpose. After each, one question,
 * which is the whole point of this part: did the screen say anything?
 *
 * A box that takes a name of digits without a word is not a crash, so no test
 * of the usual kind catches it. It is the office finding out a week later that
 * a child is called 2332.
 */

'use strict';

const { git, olaylariAl } = require('./tarayici');

/** What a careless hand and a bad one put into a box. */
const DEGERLER = [
  ['tek harf', 'a'],
  ['sadece rakam', '2332'],
  ['eksi sayı', '-5'],
  ['sıfır', '0'],
  ['on iki haneli sayı', '999999999999'],
  ['300 karakter', 'A'.repeat(300)],
  ['sadece boşluk', '   '],
  ['betik etiketi', '<script>window.__denetim=1</script>'],
  ['olay taşıyan etiket', '<img src=x onerror="window.__denetim=1">'],
  ['veritabanı denemesi', "' OR 1=1 --"],
  ['emoji', '😀😀😀'],
  ['satır sonu', 'bir\niki'],
];

/**
 * Walks one screen: every box, every value, and what the screen said.
 *
 * Nothing is submitted. The values go in and the screen is asked whether it
 * objects, which is what the office sees while typing. What happens on Save
 * is the job of the project's own checks, which know what should have been
 * written.
 */
async function aptalDenemesi(page, adres, ayarlar) {
  const bulgular = [];

  if (!(await git(page, adres))) {
    return [{ ekran: adres, tur: 'acilmadi', ne: 'Ekran açılmadı.' }];
  }

  olaylariAl(ayarlar.olaylar || []);

  const kutular = await page.evaluate(() => [...document.querySelectorAll('input, textarea')]
    .filter((e) => e.offsetParent !== null
      && !['hidden', 'submit', 'button', 'file', 'checkbox', 'radio', 'image'].includes(e.type))
    .map((e) => ({ ad: e.name || e.id || '', tur: e.type || 'text' }))
    .filter((e) => e.ad));

  for (const kutu of kutular) {
    for (const [etiket, deger] of DEGERLER) {
      const sonuc = await page.evaluate(({ ad, deger }) => {
        const alan = document.querySelector(`[name="${ad}"]`) || document.getElementById(ad);

        if (!alan) return null;

        // A line break typed into a one line box is taken out by the browser
        // before the page ever sees it, on every site there has ever been.
        // Asking the screen to warn about it is asking about the browser.
        if (alan.tagName !== 'TEXTAREA' && /[\r\n]/.test(deger)) return { atlandi: true };

        // The screen says things in its own way: a bubble the browser owns, a
        // line under the box, a red word beside the label. Rather than guess
        // at class names, the area around the box is read before and after,
        // and anything new in it counts as the screen having spoken.
        const alan_cevresi = alan.closest('div, p, li, td, fieldset') || alan.parentElement || document.body;
        const oncekiYazi = (alan_cevresi.innerText || '').trim();
        const oncekiDeger = alan.value;

        alan.value = deger;
        alan.dispatchEvent(new Event('input', { bubbles: true }));
        alan.dispatchEvent(new Event('change', { bubbles: true }));

        const sonrakiYazi = (alan_cevresi.innerText || '').trim();
        const yeniYazi = sonrakiYazi !== oncekiYazi ? sonrakiYazi.replace(oncekiYazi, '').trim() : '';

        const soylenen = (alan.validationMessage || '') || yeniYazi;

        // Whether the box is holding anything at all afterwards. Refusing is
        // the one thing a box does silently and correctly: a date box handed
        // the word "a" is left empty, and there is nothing to warn about.
        //
        // Holding something else is not refusing. A box that quietly reshapes
        // what was typed, or strips the characters it does not like, is the
        // worst case of all, because the office reads back something it never
        // wrote. Those have to stay in the report.
        const tuttugu = alan.value;

        alan.value = oncekiDeger;
        alan.dispatchEvent(new Event('input', { bubbles: true }));

        return { soylenen: soylenen.slice(0, 120), tuttu: tuttugu !== '' };
      }, { ad: kutu.ad, deger });

      if (sonuc === null || sonuc.atlandi) {
        continue;
      }

      // An empty box that may be left empty is not a finding, and neither is a
      // value the box itself refuses to hold, such as a letter in a number.
      const bosSayilir = deger.trim() === '';

      if (!sonuc.soylenen && !bosSayilir && sonuc.tuttu) {
        bulgular.push({
          ekran: adres,
          tur: 'uyari-yok',
          ne: `${kutu.ad} kutusuna "${kisa(deger)}" yazıldı, ekran hiçbir şey demedi.`,
          alan: kutu.ad,
          deneme: etiket,
        });
      }
    }
  }

  const olaylar = olaylariAl(ayarlar.olaylar || []);

  for (const olay of olaylar) {
    bulgular.push({ ekran: adres, tur: olay.tur, ne: olay.ne });
  }

  return bulgular;
}

function kisa(deger) {
  return deger.length > 24 ? `${deger.slice(0, 24)}...` : deger.replace(/\n/g, ' ');
}

module.exports = { aptalDenemesi, DEGERLER };
