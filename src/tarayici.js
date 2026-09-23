/**
 * The browser the whole run shares, and the way in.
 *
 * One browser, one signed in window: every part of the run works on the same
 * screens the office would see, in the same order, so a finding can be traced
 * back to a page rather than to a fresh session nobody has.
 */

'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

/** Opens the browser and signs in if the project said how. */
async function tarayiciAc(ayarlar) {
  // Lighthouse measures through the debugging port of a browser somebody else
  // opened. Opening it here means the measurement happens in the same signed
  // in window as everything else, rather than against a login page.
  const port = await bosPort();

  ayarlar.cdpPort = port;

  // A window of its own rather than a fresh context inside a shared browser:
  // Lighthouse arrives later through the debugging port and opens its page in
  // the browser's default context. A context created with newContext() is not
  // that one, so the signed in cookies would not be there and every screen
  // would be measured as the login page it gets redirected to.
  const klasor = fs.mkdtempSync(path.join(os.tmpdir(), 'denetim-'));
  const context = await chromium.launchPersistentContext(klasor, {
    headless: ayarlar.pencere !== true,
    viewport: { width: 1440, height: 1000 },
    args: [`--remote-debugging-port=${port}`],
  });
  const page = context.pages()[0] || await context.newPage();

  page.setDefaultTimeout(45000);
  page.setDefaultNavigationTimeout(45000);

  const olaylar = [];

  page.on('pageerror', (hata) => olaylar.push({ tur: 'betik', ne: String(hata).slice(0, 160) }));
  page.on('dialog', async (kutu) => {
    olaylar.push({ tur: 'kutu', ne: kutu.message().slice(0, 120) });
    await kutu.dismiss().catch(() => {});
  });
  page.on('response', (cevap) => {
    if (cevap.status() >= 400 && !cevap.url().includes('favicon')) {
      olaylar.push({ tur: 'istek', ne: `${cevap.status()} ${kisalt(cevap.url())}` });
    }
  });
  page.on('console', (satir) => {
    if (satir.type() === 'error') olaylar.push({ tur: 'konsol', ne: satir.text().slice(0, 160) });
  });

  const kapat = async () => {
    await context.close().catch(() => {});
    fs.rmSync(klasor, { recursive: true, force: true });
  };

  // A wrong password or a moved login box is the ordinary way this fails, and
  // it used to leave the browser's profile folder behind every time.
  try {
    if (ayarlar.giris) {
      await girisYap(page, ayarlar);
    }
  } catch (hata) {
    await kapat();

    throw hata;
  }

  return { context, page, olaylar, kapat };
}

/** Signs in the way the project described, and says so if it did not work. */
async function girisYap(page, ayarlar) {
  const { giris } = ayarlar;

  await git(page, giris.adres);

  await page.fill(giris.kullaniciKutusu || '#user_login', giris.kullanici);

  if (giris.sifre) {
    await page.fill(giris.sifreKutusu || '#user_pass', giris.sifre);
  }

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => {}),
    page.click(giris.dugme || '#wp-submit'),
  ]);
  await page.waitForTimeout(1500);

  if (giris.isaret && !(await page.locator(giris.isaret).count())) {
    throw new Error(`Giriş yapılamadı: "${giris.isaret}" ekranda yok. Kullanıcı adı ve şifreyi kontrol edin.`);
  }
}

/** Opens an address, and tries again when the network drops one request. */
async function git(page, adres) {
  for (let deneme = 1; deneme <= 3; deneme += 1) {
    try {
      await page.goto(adres, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);

      return true;
    } catch (hata) {
      if (deneme === 3) {
        return false;
      }

      await page.waitForTimeout(2500);
    }
  }

  return false;
}

/** A port nothing else is listening on. */
function bosPort() {
  return new Promise((bitir, hata) => {
    const sunucu = net.createServer();

    sunucu.on('error', hata);
    sunucu.listen(0, '127.0.0.1', () => {
      const { port } = sunucu.address();

      sunucu.close(() => bitir(port));
    });
  });
}

/** Everything the page complained about since it was last asked. */
function olaylariAl(olaylar) {
  const alinan = olaylar.slice();

  olaylar.length = 0;

  return alinan;
}

function kisalt(adres) {
  return String(adres).replace(/^https?:\/\/[^/]+/, '').slice(0, 70);
}

module.exports = { tarayiciAc, git, olaylariAl };
