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

Güvenlik bölümleri (`kotu`, `bilinen`) için ayrıca Docker gerekir. Diğer
bölümler Docker olmadan çalışır.

## Kullanım

Her projenin kendi `denetim.json` dosyası kendi klasöründe durur. Komut
bulunduğu klasördeki dosyayı okur.

```
denetim ornek > denetim.json    örnek ayar dosyası yazar
denetim                         bütün bölümleri sırasıyla çalıştırır
denetim aptal erisim            yalnız yazılan bölümleri çalıştırır
denetim maymun                  veriye dokunan bölüm, yalnız adıyla çalışır
denetim --karsilastir           geçen koşuya göre ne kapandı, ne yeni
denetim --pencere               tarayıcıyı görünür açar
denetim kaydet <adres>          kendi tıklamalarını test olarak kaydeder
denetim --yardim                kısa yardım
```

Rapor, `denetim.json` yanındaki `denetim-raporu/` klasörüne markdown ve json
olarak yazılır. Markdown okumak için, json başka bir araca vermek içindir.

## Bölümler ve çalışma sırası

Sıra sabittir. Hangi sırayla yazarsan yaz, araç kendi sırasıyla koşar.

| # | Bölüm | Ne yapar | Veriye dokunur mu |
|---|---|---|---|
| 1 | `erisim` | axe-core kuralları (wcag2a, wcag2aa, best-practice) | hayır |
| 2 | `erisim2` | pa11y ile ikinci görüş (HTML CodeSniffer) | hayır |
| 3 | `hiz` | Lighthouse: hız ve iyi alışkanlık puanı | hayır |
| 4 | `goruntu` | geçen koşunun ekran görüntüsüyle karşılaştırma | hayır |
| 5 | `aptal` | her kutuya on iki kötü değer yazar | hayır, form göndermez |
| 6 | `maymun` | gremlins.js ile rastgele tıklar, yazar, kaydırır | **evet** |
| 7 | `kotu` | OWASP ZAP ile pasif güvenlik taraması | hayır |
| 8 | `bilinen` | Nuclei ile bilinen açık şablonları | hayır |

Sıranın sebebi düzen değil. `maymun` sitenin tuttuğu veriyi değiştirir, o
yüzden siteyi ofisin bıraktığı hâliyle okuyan bütün bölümler ondan önce
bitmiş olmalıdır. İki güvenlik taraması en sonda, çünkü saniye değil dakika
sürerler.

`maymun` kendiliğinden çalışmaz. Adıyla istenmesi gerekir (`denetim maymun`),
çünkü gerçek veri üzerinde çalıştırılan bir maymunun ne yaptığı ancak yedekten
dönülerek anlaşılır.

`aptal` bölümü hiçbir formu göndermez. Değerleri kutuya yazar, ekranın itiraz
edip etmediğine bakar ve eski değeri geri koyar. Kaydedildiğinde ne yazıldığı
projenin kendi testlerinin işidir; onlar ne yazılması gerektiğini bilir.

Bir ekran hiç açılmazsa araç onu kalan bölümlerde atlar ve sonunda kaç ekranın
açılmadığını söyler. Açılmayan bir ekranın diğer bulguları zaten tahmin olur.

## Nasıl kullanılır

Bölüm bölüm düzeltme yapılmaz. Bir koşu, bir rapor, sonra ayıklama:

1. `denetim` ile hepsini koş, tek rapor çıksın.
2. Bulguları üçe ayır: hemen düzeltilecek (veri kaybı, veri sızması, yanlış
   sayı, yetki), açık işlere yazılacak, hiç yapılmayacak.
3. Yalnız birinci kovayı düzelt.
4. `denetim --karsilastir` ile bir daha koş. Rapor, geçen koşuya göre neyin
   kapandığını ve neyin yeni çıktığını yazar.

Sebebi: aynı kutuyu axe de, pa11y de, `aptal` da ayrı ayrı yazar. Araç araç
düzeltirsen aynı şeyi üç kere düzeltirsin. Neyin önemli olduğu da ancak
tamamı görülünce belli olur.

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

## Baktık ve doğru bulduk

Her bulgu bir hata değildir. Şifre kutusuna her karakter yazılabilir, on iki
haneli bir telefon numarası geçerlidir, bazı kutulardaki sıfırı panelin kendisi
yazar. Bunları rapordan sessizce silmek yerine sebebiyle birlikte
`denetim.json` içine yazılır:

```json
"kabul": [
  { "deneme": "veritabanı denemesi", "sebep": "Serbest metin kutusu tırnak kabul etmeli, kaydetme yolu zaten temizliyor." },
  { "alan": "s_phone", "deneme": "on iki haneli sayı", "sebep": "On iki haneli telefon numarası geçerli." }
]
```

Verilen bütün alanlar eşleşmelidir. Yalnız `deneme` yazılırsa o değer her
kutuda kabul edilir; `alan` da yazılırsa sadece o kutuda. Eşleşme için
`tur`, `ekran`, `alan`, `deneme` ve `kural` kullanılabilir.

`sebep` zorunludur. Sebebi yazılmayan bir satır aracı hiç başlatmaz, çünkü
sebepsiz bir kabul bir süre sonra kimsenin hatırlamadığı bir susturmadır.

Neyi kabul ettiğini söylemeyen bir satır da reddedilir. Yalnız `sebep` taşıyan
bir satır her bulguyla eşleşir ve raporu tamamen boşaltır. Aynı sebeple
tanınmayan bir anahtar (`ekrann` gibi) hata verir: yazım hatası, hiçbir şeyle
kısıtlanmamış bir satır demektir.

Kabul edilenler raporun başında sayısıyla ve sebebiyle yazılır. Sebebe
katılmayan o satırı siler, bulgu geri gelir.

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
  "bolumler": ["erisim", "erisim2", "hiz", "goruntu", "aptal", "kotu", "bilinen"],
  "hizEnCok": 3,
  "maymunSuresi": 8000,
  "rapor": "denetim-raporu"
}
```

`ekranlar` boş bırakılırsa araç başlangıç adresinden bağlantıları `derinlik`
kadar takip eder ve bulduğu ekranları gezer.

`disAdres` yalnız güvenlik bölümleri (`kotu`, `bilinen`) için gerekir. Onlar
siteye dışarıdan bakar ve Docker içinde çalışır. `localhost` üzerinde duran bir
site kendi sayfalarına da `localhost` yazar, konteyner içindeki tarayıcı o
bağlantıları takip edince kendi kapısını çalar. Site bir tünel ya da alan adı
üzerinden de açıksa o adres buraya yazılır:

```json
"adres": "http://localhost:8082/wp-admin/admin.php?page=pano",
"disAdres": "https://site.example/"
```

## Kullanılan araçlar

Playwright (tarayıcı ve tıklama kaydı), axe-core ve pa11y (erişilebilirlik),
Lighthouse (hız ve puan), pixelmatch (görüntü farkı), gremlins.js (rastgele
tıklama), OWASP ZAP ve Nuclei (güvenlik). Hepsi kendi lisanslarıyla gelir.

BackstopJS yerine görüntü karşılaştırması pixelmatch ile araç içinde yapılıyor.
BackstopJS kendi ayar dosyası ve kendi tarayıcısıyla gelir, yani aynı gezintiyi
ikinci kez yapardı; burada karşılaştırma, zaten açık olan sayfanın görüntüsü
üzerinden yürüyor.
