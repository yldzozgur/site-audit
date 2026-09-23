# denetim

Bir siteyi, onu kullanacak insanlar gibi baştan sona gezen tek komut. Dikkatsiz
kullanıcı, kötü niyetli kullanıcı ve ekran okuyucu, aynı gezintide.

Amaç kapsamlı bir test paketinin yerini tutmak değil. Amaç, canlıya geçmeden
önce her ekranda aynı soruları sormak ve **ekranın sustuğu yerleri** yazmak:
kutuya saçma bir değer girildiğinde kullanıcıya hiçbir şey söylenmiyorsa, bu
çökme değildir, bu yüzden hiçbir test onu yakalamaz. Ofis bunu bir hafta sonra,
adı 2332 olan bir öğrenci kaydında görür.

## Kurulum

```
git clone <bu repo> ~/denetim-araci
cd ~/denetim-araci
npm install
npx playwright install chromium
npm link          # "denetim" komutu her klasörde çalışır
```

Güvenlik taraması (kotu bölümü) için ayrıca Docker gerekir. Diğer bölümler
Docker olmadan çalışır.

## Kullanım

Her projenin kendi `denetim.json` dosyası kendi klasöründe durur. Komut
bulunduğu klasördeki dosyayı okur.

```
denetim ornek > denetim.json    örnek ayar dosyası yazar
denetim                         bütün bölümleri çalıştırır
denetim aptal erisim            yalnız yazılan bölümleri çalıştırır
denetim --pencere               tarayıcıyı görünür açar
denetim --yardim                kısa yardım
```

Rapor, `denetim.json` yanındaki `denetim-raporu/` klasörüne markdown ve json
olarak yazılır. Markdown okumak için, json başka bir araca vermek içindir.

## Bölümler

| Bölüm | Ne yapar | Neye bakar |
|---|---|---|
| `aptal` | Her kutuya on iki değer yazar: tek harf, sadece rakam, eksi sayı, sıfır, on iki haneli sayı, 300 karakter, boşluk, betik etiketi, olay taşıyan etiket, veritabanı denemesi, emoji, satır sonu | Ekran bir şey söyledi mi |
| `maymun` | gremlins.js ile rastgele tıklar, yazar, kaydırır | Betik hatası, 500 dönen istek, kapanmayan kutu |
| `erisim` | axe-core kurallarını uygular (wcag2a, wcag2aa, best-practice) | Erişilebilirlik ve adı olmayan kutular |
| `kotu` | OWASP ZAP ile pasif güvenlik taraması (Docker) | Eksik başlık, açıkta kalan bilgi |

`aptal` bölümü hiçbir formu göndermez. Değerleri kutuya yazar, ekranın itiraz
edip etmediğine bakar ve eski değeri geri koyar. Kaydedildiğinde ne yazıldığı
projenin kendi testlerinin işidir; onlar ne yazılması gerektiğini bilir.

## Veriye dokunmama

Araç gerçek veri üzerinde çalıştırılabilsin diye iki koruma var.

- `dokunma` listesindeki adresler hiç açılmaz.
- `basma` listesindeki kelimeleri taşıyan düğmeler (sil, remove, çıkış...)
  maymun salınmadan önce sayfadan çıkarılır. Maymuna "şuna basma"
  denemez, o yüzden düğme ortadan kaldırılır.

Yine de ilk koşuyu bir kopya üzerinde yapmak doğrusudur.

## Şifre

`denetim.json` içine şifre yazılmaz. `${ADI}` biçiminde yazılan bir değer
ortam değişkeninden okunur:

```json
"giris": { "kullanici": "yonetici", "sifre": "${DENETIM_SIFRE}" }
```

```
DENETIM_SIFRE='...' denetim
```

Ortamda o değişken yoksa araç çalışmaz ve bunu açıkça söyler. `denetim.json`
dosyasını yine de projenin `.gitignore` dosyasına koymak iyi olur.

## Örnek ayar dosyası

```json
{
  "adres": "http://localhost:8080/panel",
  "giris": {
    "adres": "http://localhost:8080/giris",
    "kullanici": "yonetici",
    "sifre": "${DENETIM_SIFRE}",
    "kullaniciKutusu": "#user_login",
    "sifreKutusu": "#user_pass",
    "dugme": "#wp-submit",
    "isaret": "#adminmenu"
  },
  "ekranlar": ["/panel/ogrenciler", "/panel/ogrenci-ekle"],
  "derinlik": 1,
  "dokunma": ["logout", "action=delete"],
  "bolumler": ["aptal", "maymun", "erisim", "kotu"],
  "maymunSuresi": 8000,
  "rapor": "denetim-raporu"
}
```

`ekranlar` boş bırakılırsa araç başlangıç adresinden bağlantıları `derinlik`
kadar takip eder ve bulduğu ekranları gezer.

## Kullanılan araçlar

Playwright (tarayıcı), axe-core (erişilebilirlik), gremlins.js (rastgele
tıklama), OWASP ZAP (güvenlik). Hepsi kendi lisanslarıyla gelir.
