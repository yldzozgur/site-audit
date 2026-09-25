/**
 * The monkey: clicks anywhere, types anything, scrolls, and does it fast.
 *
 * gremlins.js is loaded into the page and let loose for a few seconds. What
 * the run watches is not the clicking but what the page does under it: a
 * script error, a request that comes back 500, a box the page cannot close.
 *
 * Buttons that delete things are covered first, because a monkey pressing
 * Delete on a real record is not a finding, it is an accident.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { git, olaylariAl } = require('./tarayici');

const GREMLINS = path.join(__dirname, '..', 'node_modules', 'gremlins.js', 'dist', 'gremlins.min.js');

/** Whether the monkey can run at all on this machine. */
function maymunVarMi() {
  return fs.existsSync(GREMLINS);
}

/** Lets the monkey loose on one screen and reports what broke. */
async function maymunSal(page, adres, ayarlar) {
  if (!maymunVarMi()) {
    return [{ ekran: adres, tur: 'eksik', ne: 'gremlins.js kurulu değil, maymun bölümü atlandı.' }];
  }

  if (!(await git(page, adres))) {
    return [{ ekran: adres, tur: 'acilmadi', ne: 'Ekran açılmadı.' }];
  }

  olaylariAl(ayarlar.olaylar || []);

  // Anything that removes a record, or signs the run out, is taken out of the
  // page first. The monkey cannot be told what not to press.
  const kapatilan = await page.evaluate((kelimeler) => {
    const tehlikeli = [...document.querySelectorAll('a, button, input[type=submit]')]
      .filter((e) => {
        const yazi = `${e.innerText || e.value || ''} ${e.title || ''} ${e.className || ''}`.toLowerCase();

        return kelimeler.some((kelime) => yazi.includes(kelime));
      });

    tehlikeli.forEach((e) => e.remove());

    return tehlikeli.length;
  }, ayarlar.basma);

  // A link takes the monkey to another screen and the run loses the page it
  // was watching. Other screens get their own turn, so links stay put.
  await page.evaluate(() => {
    document.addEventListener('click', (olay) => {
      const bag = olay.target.closest && olay.target.closest('a[href]');

      const nereye = bag ? bag.getAttribute('href') : '';

      // Not a link that does its work in place: one starting with # stays on
      // the screen, and one starting with javascript: is a button somebody
      // wrote as a link. Stopping those would hide exactly what the monkey is
      // here to press.
      if (bag && !nereye.startsWith('#') && !/^javascript:/i.test(nereye)) {
        olay.preventDefault();
      }
    }, true);
  });

  await page.addScriptTag({ path: GREMLINS });

  // A form the monkey sends still reloads the page. What the server said is
  // already in the events; the script errors of the old page are gone with it.
  const bitti = await page.evaluate((sure) => new Promise((bitir) => {
    window.__denetimHata = [];

    const eskiHata = window.onerror;

    window.onerror = function (mesaj) {
      window.__denetimHata.push(String(mesaj).slice(0, 160));

      return eskiHata ? eskiHata.apply(this, arguments) : false;
    };

    window.gremlins.createHorde({
      species: [
        window.gremlins.species.clicker(),
        window.gremlins.species.toucher(),
        window.gremlins.species.formFiller(),
        window.gremlins.species.scroller(),
        window.gremlins.species.typer(),
      ],
      mogwais: [window.gremlins.mogwais.alert()],
      strategies: [window.gremlins.strategies.distribution({ delay: 20 })],
    }).unleash().then(bitir, bitir);

    setTimeout(bitir, sure);
  }), ayarlar.maymunSuresi).then(() => true, (hata) => {
    if (/context was destroyed|navigat/i.test(hata.message)) {
      return false;
    }

    throw hata;
  });

  // The wait below is what actually gives the new page time to arrive: asked
  // this early, the browser is still on the old document and answers for that
  // one. It costs nothing and it is one less thing to be surprised by.
  if (!bitti) {
    await page.waitForLoadState('load').catch(() => {});
  }

  await page.waitForTimeout(1500);

  const sayfadaki = await page.evaluate(() => window.__denetimHata || []).catch(() => []);
  const bulgular = [];

  for (const hata of sayfadaki) {
    bulgular.push({ ekran: adres, tur: 'maymun-betik', ne: hata });
  }

  for (const olay of olaylariAl(ayarlar.olaylar || [])) {
    // A request the monkey made up is not the site's fault; a 500 is.
    if (olay.tur === 'istek' && /^40[034]/.test(olay.ne)) {
      continue;
    }

    bulgular.push({ ekran: adres, tur: `maymun-${olay.tur}`, ne: olay.ne });
  }

  // Said on the way past rather than written into the report. It is the run
  // telling you what it did to keep the office's records safe, and twenty four
  // lines of it read like twenty four things wrong with the site.
  if (kapatilan > 0) {
    process.stdout.write(`      ${kapatilan} silme ya da çıkış düğmesi maymundan önce sayfadan alındı.\n`);
  }

  return bulgular;
}

module.exports = { maymunSal, maymunVarMi };
