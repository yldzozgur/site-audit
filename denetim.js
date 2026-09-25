#!/usr/bin/env node

/**
 * denetim: one command that goes through a site the way the people who will
 * use it do, including the ones having a bad day and the one trying to break
 * in, and writes down everything it finds.
 *
 *   denetim ornek > denetim.json     write a config to start from
 *   denetim                          run every part against denetim.json here
 *   denetim aptal erisim             run only the parts named
 *   denetim maymun                   the part that touches data, asked for by name
 *   denetim --pencere                run with the browser window showing
 *   denetim --karsilastir            say what closed and what is new since last run
 *   denetim kaydet <adres>           record your own clicks as a Playwright test
 *
 * Nothing here is clever. Its whole value is that it is the same walk every
 * time, on every screen, in the same order, and that it says out loud where
 * the screen said nothing.
 */

'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const { ayarlariOku, VARSAYILAN, SIRA } = require('./src/ayarlar');
const { tarayiciAc } = require('./src/tarayici');
const { ekranlariBul } = require('./src/gezinti');
const { aptalDenemesi } = require('./src/aptal');
const { maymunSal } = require('./src/maymun');
const { erisimDenemesi } = require('./src/erisim');
const { ikinciGorus, ikinciKapat } = require('./src/erisim-ikinci');
const { hizOlcumu } = require('./src/hiz');
const { goruntuKarsilastir } = require('./src/goruntu');
const { kotuDenemesi } = require('./src/kotu');
const { bilinenAciklar } = require('./src/bilinen');
const { raporYaz, oncekiRapor, farkiSoyle, ayikla, SOYLEM } = require('./src/rapor');

const ORNEK = {
  adres: 'http://localhost:8080/panel',
  giris: {
    adres: 'http://localhost:8080/giris',
    kullanici: 'yonetici',
    sifre: '${DENETIM_SIFRE}',
    kullaniciKutusu: '#user_login',
    sifreKutusu: '#user_pass',
    dugme: '#wp-submit',
    isaret: '#adminmenu',
  },
  ekranlar: ['/panel/ogrenciler', '/panel/ogrenci-ekle'],
  dokunma: ['logout', 'action=delete'],
  kabul: [
    { alan: 'Password', sebep: 'Şifre kutusu her karakteri kabul eder, tek kural uzunluk.' },
  ],
  bolumler: VARSAYILAN.bolumler,
  hizEnCok: 3,
  maymunSuresi: 8000,
  rapor: 'denetim-raporu',
};

/**
 * Findings that mean the run could not look, rather than that it looked and
 * found something. A screen one of these lands on is not compared with the
 * same screen from another run: nothing was seen there to compare.
 */
const BAKILAMADI = ['eksik', 'acilmadi', 'erisim-calismadi'];

/** What each part is, when the run reaches it. */
const ISLER = {
  erisim: (t, ekran, ayarlar) => erisimDenemesi(t.page, ekran, ayarlar),
  erisim2: (t, ekran, ayarlar) => ikinciGorus(t.page, ekran, ayarlar),
  hiz: (t, ekran, ayarlar) => hizOlcumu(ekran, ayarlar),
  goruntu: (t, ekran, ayarlar) => goruntuKarsilastir(t.page, ekran, ayarlar),
  aptal: (t, ekran, ayarlar) => aptalDenemesi(t.page, ekran, ayarlar),
  maymun: (t, ekran, ayarlar) => maymunSal(t.page, ekran, ayarlar),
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

  if (argumanlar[0] === 'kaydet') {
    return kaydet(argumanlar[1]);
  }

  let ayarlar;

  try {
    ayarlar = ayarlariOku(process.cwd());
  } catch (hata) {
    console.error(hata.message);

    return 1;
  }

  // A name nobody recognises used to be dropped in silence, so "denetim erism"
  // quietly ran everything, including the parts that take minutes.
  const adlar = argumanlar.filter((a) => !a.startsWith('-'));
  const taninmayan = adlar.filter((a) => !SIRA.some((b) => b.ad === a));

  if (taninmayan.length > 0) {
    console.error(`Bilinmeyen bölüm: ${taninmayan.join(', ')}`);
    console.error(`Bölümler: ${SIRA.map((b) => b.ad).join(', ')}`);

    return 1;
  }

  if (adlar.length > 0) {
    ayarlar.bolumler = adlar;
  }

  ayarlar.pencere = argumanlar.includes('--pencere');
  ayarlar.olaylar = [];

  const karsilastir = argumanlar.includes('--karsilastir');
  const onceki = karsilastir ? oncekiRapor(ayarlar) : null;

  // Whatever order the project wrote its parts in, they run in ours: the ones
  // that only look before the one that presses things.
  const koslar = SIRA.filter((bolum) => ayarlar.bolumler.includes(bolum.ad));

  if (koslar.length === 0) {
    console.error('Çalıştırılacak bölüm yok. Bölümler: ' + SIRA.map((b) => b.ad).join(', '));

    return 1;
  }

  const basladi = Date.now();
  const bulgular = [];

  console.log(`Denetim başlıyor: ${ayarlar.adres}`);
  console.log(`Sıra: ${koslar.map((b) => b.ad).join(' > ')}`);

  if (koslar.some((b) => b.ad === 'maymun')) {
    console.log('Dikkat: maymun bölümü form gönderir, veriye dokunur. Yedek alınmış olmalı.');
  }

  let tarayici = null;
  const acilmayan = new Set();
  const bakildi = [];
  const bakilmadi = [];

  try {
    if (koslar.some((b) => b.nasil === 'ekran')) {
      tarayici = await tarayiciAc(ayarlar);
      ayarlar.olaylar = tarayici.olaylar;

      const ekranlar = await ekranlariBul(tarayici.page, ayarlar);

      console.log(`${ekranlar.length} ekran gezilecek.`);

      for (const bolum of koslar.filter((b) => b.nasil === 'ekran')) {
        console.log('');
        console.log(`== ${bolum.anlat}`);

        const buBolum = [];
        // Speed is the slow one, so it stops after the first few screens.
        const liste = bolum.ad === 'hiz' ? ekranlar.slice(0, ayarlar.hizEnCok) : ekranlar;

        for (const [sira, ekran] of liste.entries()) {
          if (acilmayan.has(ekran)) {
            continue;
          }

          const kisa = ekran.replace(/^https?:\/\/[^/]+/, '') || '/';

          process.stdout.write(`   (${sira + 1}/${liste.length}) ${kisa}\n`);

          // One screen that throws used to take the run with it, and with it
          // every finding gathered so far. A screen that fails is one finding.
          let cikan = [];

          try {
            cikan = await ISLER[bolum.ad](tarayici, ekran, ayarlar);
          } catch (hata) {
            cikan = [{ ekran, tur: 'eksik', ne: `${bolum.ad} bu ekranda yarıda kaldı: ${String(hata.message).slice(0, 110)}` }];
          }

          // A screen that will not open makes every later finding about it a
          // guess, so it is dropped from the rest of the run and said out loud.
          if (cikan.some((b) => b.tur === 'acilmadi')) {
            acilmayan.add(ekran);
            console.log(`   ! ${kisa} açılmadı, kalan bölümlerde atlanacak.`);
          }

          // What a part did on a screen is recorded, so a later run knows
          // whether something missing today was fixed or simply never looked
          // at. A part that fell over is not a part that found nothing.
          if (cikan.some((b) => BAKILAMADI.includes(b.tur))) {
            bakilmadi.push(`${bolum.ad}|${ekran}`);
          } else {
            bakildi.push(`${bolum.ad}|${ekran}`);
          }

          buBolum.push(...cikan.map((b) => ({ ...b, bolum: bolum.ad })));
        }

        const buNotlar = buBolum.filter((b) => SOYLEM.has(b.tur)).length;

        console.log(`   ${buBolum.length - buNotlar} bulgu${buNotlar > 0 ? `, ${buNotlar} not` : ''}.`);
        bulgular.push(...buBolum);
      }
    }
  } catch (hata) {
    console.error(`Gezinti yarıda kaldı: ${hata.message}`);
    bulgular.push({ ekran: ayarlar.adres, tur: 'eksik', ne: `Gezinti yarıda kaldı: ${hata.message}` });
  } finally {
    await ikinciKapat();

    if (tarayici) {
      await tarayici.kapat();
    }
  }

  for (const bolum of koslar.filter((b) => b.nasil === 'site')) {
    console.log('');
    console.log(`== ${bolum.anlat} (dakikalar sürebilir)`);

    const cikan = (bolum.ad === 'kotu' ? kotuDenemesi : bilinenAciklar)(ayarlar);

    if (cikan.some((b) => BAKILAMADI.includes(b.tur))) {
      bakilmadi.push(`${bolum.ad}|site`);
    } else {
      bakildi.push(`${bolum.ad}|site`);
    }

    const oNotlar = cikan.filter((b) => SOYLEM.has(b.tur)).length;

    console.log(`   ${cikan.length - oNotlar} bulgu${oNotlar > 0 ? `, ${oNotlar} not` : ''}.`);
    bulgular.push(...cikan.map((b) => ({ ...b, bolum: bolum.ad })));
  }

  ayarlar.bakildi = bakildi;
  ayarlar.bakilmadi = bakilmadi;

  // What the project has already answered for goes before the comparison, not
  // after it. Compared before, an accepted finding is missing from the report
  // it is compared against and reported as new on every run for ever.
  const { kalan, kabuller } = ayikla(bulgular, ayarlar.kabul);
  const fark = onceki ? farkiSoyle(onceki, kalan, bakildi) : null;
  const { mdYol } = raporYaz(kalan, ayarlar, (Date.now() - basladi) / 1000, fark, kabuller);
  const kabul = bulgular.length - kalan.length;

  console.log('');

  if (fark) {
    console.log(`Geçen koşuya göre: ${fark.kapanan.length} kapandı, ${fark.yeni.length} yeni.`);
  }

  if (acilmayan.size > 0) {
    console.log(`Açılmayan ekran: ${acilmayan.size}. Önce bunlar düzeltilmeli.`);
  }

  if (kabul > 0) {
    console.log(`${kabul} bulgu denetim.json içinde sebebiyle kabul edilmiş.`);
  }

  const notlar = kalan.filter((b) => SOYLEM.has(b.tur)).length;

  console.log(`${kalan.length - notlar} bulgu${notlar > 0 ? `, ${notlar} not` : ''}. `
    + `Rapor: ${path.relative(process.cwd(), mdYol)}`);

  return 0;
}

/** Hands the keyboard over: your own clicks, written out as a test. */
function kaydet(adres) {
  if (!adres) {
    console.error('Adres gerekli: denetim kaydet https://site/ekran');

    return 1;
  }

  const calisan = spawnSync('npx', ['playwright', 'codegen', adres], {
    stdio: 'inherit',
    cwd: __dirname,
  });

  return calisan.status === 0 ? 0 : 1;
}

function yardim() {
  return [
    'denetim: bir siteyi baştan sona, aptal ve kötü niyetli kullanıcı gibi dener.',
    '',
    '  denetim ornek > denetim.json   örnek ayar dosyası yazar',
    '  denetim                        bütün bölümleri sırasıyla çalıştırır',
    '  denetim aptal erisim           yalnız yazılan bölümleri çalıştırır',
    '  denetim --karsilastir          geçen koşuya göre ne kapandı, ne yeni',
    '  denetim --pencere              tarayıcıyı görünür açar',
    '  denetim kaydet <adres>         kendi tıklamalarını test olarak kaydeder',
    '',
    'Bölümler, çalışma sırasıyla:',
    ...SIRA.map((b) => `  ${b.ad.padEnd(8)} ${b.anlat}`),
    '',
    'maymun veriye dokunduğu için kendiliğinden çalışmaz, adıyla istenmelidir.',
  ].join('\n');
}

if (require.main === module) {
  calis().then((kod) => process.exit(kod), (hata) => {
    console.error(hata);
    process.exit(1);
  });
}

module.exports = { calis };
