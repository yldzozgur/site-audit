#!/usr/bin/env node

/**
 * denetim: one command that goes through a site the way the people who will
 * use it do, including the ones having a bad day and the one trying to break
 * in, and writes down everything it finds.
 *
 *   denetim ornek > denetim.json     write a config to start from
 *   denetim                          run every part against denetim.json here
 *   denetim aptal erisim             run only the parts named
 *   denetim --pencere                run with the browser window showing
 *
 * Nothing here is clever. Its whole value is that it is the same walk every
 * time, on every screen, and that it says out loud where the screen said
 * nothing.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { ayarlariOku, VARSAYILAN } = require('./src/ayarlar');
const { tarayiciAc } = require('./src/tarayici');
const { ekranlariBul } = require('./src/gezinti');
const { aptalDenemesi } = require('./src/aptal');
const { maymunSal } = require('./src/maymun');
const { erisimDenemesi } = require('./src/erisim');
const { kotuDenemesi } = require('./src/kotu');
const { raporYaz } = require('./src/rapor');

const ORNEK = {
  adres: 'http://localhost:8080/panel',
  giris: {
    adres: 'http://localhost:8080/giris',
    kullanici: 'yonetici',
    sifre: 'SIFRE',
    kullaniciKutusu: '#user_login',
    sifreKutusu: '#user_pass',
    dugme: '#wp-submit',
    isaret: '#adminmenu',
  },
  ekranlar: ['/panel/ogrenciler', '/panel/ogrenci-ekle'],
  dokunma: ['logout', 'action=delete'],
  bolumler: ['aptal', 'maymun', 'erisim', 'kotu'],
  maymunSuresi: 8000,
  rapor: 'denetim-raporu',
};

async function calis() {
  const argumanlar = process.argv.slice(2);

  if (argumanlar.includes('ornek')) {
    process.stdout.write(`${JSON.stringify(ORNEK, null, 2)}\n`);

    return 0;
  }

  if (argumanlar.includes('--yardim') || argumanlar.includes('-h')) {
    process.stdout.write(`${yardim()}\n`);

    return 0;
  }

  let ayarlar;

  try {
    ayarlar = ayarlariOku(process.cwd());
  } catch (hata) {
    console.error(hata.message);

    return 1;
  }

  const istenen = argumanlar.filter((a) => VARSAYILAN.bolumler.includes(a));

  if (istenen.length > 0) {
    ayarlar.bolumler = istenen;
  }

  ayarlar.pencere = argumanlar.includes('--pencere');
  ayarlar.olaylar = [];

  const basladi = Date.now();
  const bulgular = [];

  console.log(`Denetim başlıyor: ${ayarlar.adres}`);

  let tarayici = null;

  try {
    tarayici = await tarayiciAc(ayarlar);
    ayarlar.olaylar = tarayici.olaylar;

    const ekranlar = await ekranlariBul(tarayici.page, ayarlar);

    console.log(`${ekranlar.length} ekran gezilecek.`);

    for (const [sira, ekran] of ekranlar.entries()) {
      const kisa = ekran.replace(/^https?:\/\/[^/]+/, '') || '/';

      console.log(`(${sira + 1}/${ekranlar.length}) ${kisa}`);

      if (ayarlar.bolumler.includes('aptal')) {
        bulgular.push(...await aptalDenemesi(tarayici.page, ekran, ayarlar));
      }

      if (ayarlar.bolumler.includes('erisim')) {
        bulgular.push(...await erisimDenemesi(tarayici.page, ekran));
      }

      if (ayarlar.bolumler.includes('maymun')) {
        bulgular.push(...await maymunSal(tarayici.page, ekran, ayarlar));
      }
    }
  } catch (hata) {
    console.error(`Gezinti yarıda kaldı: ${hata.message}`);
    bulgular.push({ ekran: ayarlar.adres, tur: 'eksik', ne: `Gezinti yarıda kaldı: ${hata.message}` });
  } finally {
    if (tarayici) {
      await tarayici.browser.close().catch(() => {});
    }
  }

  if (ayarlar.bolumler.includes('kotu')) {
    console.log('Güvenlik taraması (OWASP ZAP) çalışıyor, birkaç dakika sürebilir.');
    bulgular.push(...kotuDenemesi(ayarlar));
  }

  const { mdYol } = raporYaz(bulgular, ayarlar, (Date.now() - basladi) / 1000);

  console.log('');
  console.log(`${bulgular.length} bulgu. Rapor: ${path.relative(process.cwd(), mdYol)}`);

  return 0;
}

function yardim() {
  return [
    'denetim: bir siteyi baştan sona, aptal ve kötü niyetli kullanıcı gibi dener.',
    '',
    '  denetim ornek > denetim.json   örnek ayar dosyası yazar',
    '  denetim                        bütün bölümleri çalıştırır',
    '  denetim aptal erisim           yalnız yazılan bölümleri çalıştırır',
    '  denetim --pencere              tarayıcıyı görünür açar',
    '',
    'Bölümler:',
    '  aptal   her kutuya saçma ve kötü niyetli değerler yazar, uyarı çıkıyor mu bakar',
    '  maymun  rastgele tıklar ve yazar (gremlins.js), betik ve sunucu hatası arar',
    '  erisim  erişilebilirlik ve kullanılabilirlik kurallarını uygular (axe-core)',
    '  kotu    OWASP ZAP ile güvenlik taraması yapar (Docker gerekir)',
  ].join('\n');
}

if (require.main === module) {
  calis().then((kod) => process.exit(kod), (hata) => {
    console.error(hata);
    process.exit(1);
  });
}

module.exports = { calis };
