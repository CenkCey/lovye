# Lövye kullanım kılavuzu

## 1. Windows’a kurulum

Windows 10 veya 11 (64 bit) gerekir.

1. [Son sürüm sayfasından](https://github.com/CenkCey/lovye/releases/latest) `Lovye-Setup-1.1.1.exe` dosyasını indir ve çalıştır.
2. “Windows kişisel bilgisayarınızı korudu” uyarısı çıkarsa **Ek bilgi**, sonra **Yine de çalıştır**’a bas. Uyarı, dosyanın ücretli bir kod imzası taşımamasından kaynaklanır.
3. Yönetici iznini onayla. Kurulum, özel ağlar için güvenlik duvarı iznini de ekler.
4. Lövye açılır ve **Eşleme** bölümünde kod görünür.

![Windows eşleme penceresi](images/panel.webp)

Pencereyi kapatınca Lövye sistem tepsisinde çalışmaya devam eder. Tamamen kapatmak için tepsi simgesine sağ tıklayıp **Çıkış**’ı seç. Bilgisayar açılınca kendiliğinden başlaması için **Ayarlar**’da **Windows ile başlat**’ı aç.

> Wi‑Fi ağın Windows’ta “Ortak ağ” olarak kayıtlıysa yerel bağlantı engellenebilir. Ayarlar, Ağ ve İnternet, Wi‑Fi, ağının özellikleri bölümünden **Özel ağ**’ı seç.

## 2. Telefona kurulum

### iPhone

iOS 17 veya üstü bir iPhone, Xcode 16 veya üstü yüklü bir Mac ve Node.js 22 veya üstü gerekir.

1. Mac’te Terminal’i aç ve şunları çalıştır:

   ```sh
   git clone https://github.com/CenkCey/lovye.git
   cd lovye
   npm install
   npm run ios
   ```

2. Xcode açılınca soldan **Lovye** projesini, sonra **Signing & Capabilities** sekmesini seç. **Team** alanında kendi Apple hesabını seç. Bundle identifier kullanılamıyor uyarısı çıkarsa `dev.cenkcey.lovye` değerini benzersiz bir adla değiştir.
3. iPhone’u kabloyla bağla, üstteki cihaz listesinden seç ve **Run**’a bas.
4. İlk seferde iPhone’da Ayarlar, Gizlilik ve Güvenlik, **Geliştirici Modu**’nu açman gerekir. Ücretsiz hesap kullanıyorsan Ayarlar, Genel, **VPN ve Aygıt Yönetimi** bölümünden geliştirici hesabına güven.

Ücretsiz Apple hesabıyla kurulan uygulama yedi gün çalışır, sonra Xcode’dan yeniden **Run** demek gerekir. Eşleme kaybolmaz. Ücretli geliştirici hesabında bu süre bir yıldır. Ücretsiz hesap telefonda aynı anda en fazla üç uygulamaya izin verir.

### Android

Android 11 veya üstü gerekir. Mac veya geliştirici hesabı gerekmez.

1. Telefonda [son sürüm sayfasını](https://github.com/CenkCey/lovye/releases/latest) aç ve `Lovye-1.1.1.apk` dosyasını indir.
2. Dosyaya dokun. Telefon izin isterse tarayıcın için **Bu kaynaktan izin ver**’i aç ve geri dön.
3. **Yükle**’ye bas. Play Protect uyarı gösterirse ayrıntılardan yüklemeye devam et. Uyarı, uygulamanın Play Store’dan gelmemesindendir.

Uygulama açılıyor ama ekran bozuk görünüyorsa Play Store’dan **Android System WebView**’i güncelle. Yeni bir sürüm “uygulama yüklenemedi” diye reddedilirse eskisini kaldırıp yeniden yükle ve bir kez daha eşle.

## 3. Eşleme

1. Bilgisayarda Lövye penceresini aç, soldan **Eşleme**’yi seç.
2. Telefonda **Kodu tara**’ya dokun, kamera iznini ver ve kodu çerçeveye al.
3. iPhone yerel ağ izni isterse onayla.

Kod tek kullanımlıktır ve üç dakika geçerlidir. Altındaki çizgi kalan süreyi gösterir. Eşleme bir kez yapılır, sonraki açılışlarda telefon kendiliğinden bağlanır.

## 4. Kendi panonu tasarla

![Windows uygulamasındaki Tasarım bölümü](images/designer.webp)

Windows penceresinde **Tasarım**’ı aç. Ortadaki telefon canlı bir önizlemedir, yaptığın her değişiklik bağlı telefona hemen geçer.

- **Eklemek:** Alttaki widget’lardan birine tıkla.
- **Taşımak:** Widget’ı sürükle. Aynı boyuttaki bir widget’ın üstüne bırakırsan yer değiştirirler.
- **Boyutlandırmak:** Köşesinden çek ya da sağdaki En ve Boy düğmelerini kullan.
- **Ayarlamak:** Widget’ı seçince sağda ayarları açılır. Grafik için işlemci, ekran kartı, bellek veya ağ seçilir. Tuş için uygulama, klasör, bağlantı, kısayol, komut veya hazır işlem seçilir.
- **Sayfalar:** Üstteki **Yeni sayfa** ile çoğalt. Telefonda parmağını yana çekerek geçersin.
- **Görünüm:** Hiçbir widget seçili değilken sağda sekiz tema, cam seviyesi ve telefonda görünecek modlar ile sıraları bulunur.
- **Geri al** son değişiklikleri tek tek geri alır.

Panoyu telefondan da **Düzenle** ile değiştirebilirsin.

## 5. Telefonda kullanım

Uygulama yalnızca yatay çalışır. Mod çubuğu, kamera çentiğinin karşısındaki kısa kenardadır. Telefonu ters çevirince o da taraf değiştirir. Sağdaki kaydırma çubuğu ve altındaki düğme bulunduğun moda göre iş yapar. Alttaki tuşlar da moda özeldir, yana kaydırınca devamı gelir.

| Mod | Çubuk | Ana düğme |
| --- | --- | --- |
| Yüzey | Sayfayı kaydırır | Sol tık, basılı tutulabilir |
| Klavye | İmleci oynatır | Enter |
| Terminal | Önceki ve sonraki komut | Enter |
| Ekran | Kaydırır | Sol tık |
| Pencere | Pencere seçer | Öne getirir |
| Dosya | Dosya seçer | Klasörü açar, dosyayı indirir |
| Ses | Düzeyi değiştirir | Çalar, duraklatır |
| Sistem | İşlem seçer | İşlemi sonlandırır, iki kez basmak gerekir |

**Pano.** Tasarladığın sayfa. Sağ alttaki **Düzenle** ile telefonda da değiştirirsin. Ses ve parlaklık widget’larını parmağınla sürükle, grafiğe dokununca o andaki değeri gör.

**Yüzey.** İki parmakla dokunmak sağ tık, sürüklemek kaydırmadır. İki parmağı açıp kapatmak sayfayı yakınlaştırır. Çift dokunup sürüklersen taşır. Üç parmakla yukarı görev görünümü, aşağı masaüstü, yana masaüstü değiştirmedir.

**Klavye.** Yazı satırına dokununca telefon klavyesi açılır, dikte de çalışır. Ctrl, Alt, Shift ve Win bir sonraki tuşa kadar basılı kalır. **Pano** bilgisayarda kopyaladığın son 20 metni gösterir, seçtiğini yapıştırır. **İmza at** parmağınla attığın imzayı açık belgeye yapıştırır.

**Terminal.** **Yeni** ile PowerShell, Komut İstemi veya WSL açılır. Bağlantı kopsa da terminal çalışmaya devam eder.

**Ekran.** Dokunduğun yere tıklar, basılı tutmak sağ tıktır, iki parmak yakınlaştırır. **Tam ekran** diğer her şeyi gizler. **Net görüntü** yazıları keskinleştirir. **Görüntü al** ekran görüntüsünü bilgisayara kaydedip telefona da gönderir. Bilgisayarın sesi kapalı başlar, **Sesi aç** ile telefondan duyarsın.

**Pencere.** **Görüntüle** yalnızca o pencereyi Ekran modunda açar. **Uygulama başlat** Başlat menüsündeki her şeyi arar.

**Dosya.** **Telefondan gönder** dosyayı açık klasöre kaydeder. İndirdiğin dosya iPhone’da paylaşım menüsünde açılır, Android’de İndirilenler içindeki Lövye klasörüne kaydedilir. Silinenler Geri Dönüşüm Kutusu’na gider. **Panoya ekle** seçili öğeyi panoda bir tuş yapar.

**Ses.** **Uygulamalar** her uygulamanın sesini ayrı ayarlar. **Parlaklık** dizüstü ekranını ve DDC/CI destekleyen monitörleri kontrol eder. Çalan parçanın adı ve kapağı görünür.

**Sistem.** **Güç anahtarları** iki adımlıdır. Birine dokun, 3,5 saniye içinde kırmızıya dönen düğmeye yeniden bas.

Alttaki bilgisayar adına dokununca **Görünüm**, bilgisayar değiştirme, Face ID kilidi (Android’de ekran kilidi) ve bilgisayarı unutma seçenekleri açılır.

## 6. Wi‑Fi dışından bağlanma

**Ayarlar**’da **Wi‑Fi dışından erişim** açıksa ayrıca bir ayar gerekmez. Bilgisayarın açık, internete bağlı ve Lövye’nin çalışıyor olması yeterli. Telefonda bilgisayar adının altında “İnternet” yazar. Bilgisayarı telefonun erişim noktasına bağladığında da çalışır.

### Zor ağlar

Bazı mobil ve kurumsal ağlar iki cihazın doğrudan konuşmasını engeller. Telefonda “doğrudan yol açılamadı” yazarsa iki çözüm var:

- **Tailscale (en kolayı):** Bilgisayara ve telefona Tailscale kurup aynı hesapla giriş yap. Sonra aynı Wi‑Fi’dayken Lövye’ye bir kez bağlan. Telefon yeni adresi kaydeder.
- **TURN sunucusu:** Kendi sunucun varsa adresini Windows penceresinde **Ayarlar**, **Zor ağlar için aktarma sunucusu** bölümüne yaz, ardından aynı Wi‑Fi’da bir kez bağlan.

## 7. League of Legends ve Telegram

Maç bulununca telefonda geri sayımlı bir kart açılır, **Kabul et** veya **Reddet**’e dokunursun. Telefonda Lövye kapalıyken haber almak için:

1. Telegram’da @BotFather ile bir bot aç ve anahtarını kopyala.
2. Windows penceresinde **Ayarlar**, **League maçları için Telegram bildirimi** bölümüne yapıştırıp kaydet.
3. Orada yazan `/start` kodunu botuna gönder.

Bot anahtarı LocalDock’ta kullandığınla aynıysa iki uygulamayı aynı anda çalıştırma, Telegram bir bota tek dinleyici kabul eder.

## 8. Sorun giderme

| Belirti | Çözüm |
| --- | --- |
| “Bilgisayara ulaşılamıyor” | Bilgisayar uykuda olabilir. Lövye’nin tepside çalıştığını ve ağın “Özel ağ” olduğunu kontrol et |
| Telefon yerel ağda bulamıyor | iPhone’da Ayarlar, Gizlilik ve Güvenlik, Yerel Ağ bölümünde Lövye açık olmalı |
| Bazı pencerelerde tıklama çalışmıyor | O pencere yönetici olarak çalışıyordur. Lövye’yi tepsiden kapat, sağ tıklayıp **Yönetici olarak çalıştır** ile aç |
| Yönetici onayı (UAC) veya oturum açma ekranı kontrol edilemiyor | Windows bu ekranları bütün programlara kapatır |
| Oyun veya korumalı video siyah görünüyor | Özel tam ekran oyunlar ve DRM’li videolar yakalanamaz. Oyunu kenarlıksız pencerede aç |
| “Eşleme geçersiz” | Kod kullanılmış veya süresi dolmuştur. **Kodu yenile**’ye basıp yeniden tara |

Kapalı veya uykudaki bilgisayarı uzaktan açmak mümkün değildir. Uzaktan kullanacaksan Windows’un uyku süresini uzat.

## 9. Güvenlik

Eşlenmiş telefon, bilgisayarın başında oturan biriyle aynı yetkiye sahiptir. Telefonunu kaybedersen Windows penceresinde **Eşleme**’den **Kaldır**’a iki kez bas, bağlantısı o anda kesilir. Telefonda Face ID kilidini veya ekran kilidini açmanı öneririm.
